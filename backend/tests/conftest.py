import hashlib
import math
from pathlib import Path
import sys
from typing import List
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.database.base import Base
from app.database.session import build_engine, get_db
from app.rag.pipeline import set_custom_embedder
import app.rag.pipeline as rag_pipeline


class DeterministicTestEmbedder:
    """Fast deterministic 64-dim bag-of-word hash embedder for isolated ChromaDB tests."""

    dim = 64

    def _embed(self, text: str) -> List[float]:
        vec = [0.0] * self.dim
        for word in text.lower().split():
            digest = hashlib.sha256(word.encode("utf-8")).digest()
            idx = digest[0] % self.dim
            vec[idx] += 1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        return [self._embed(t) for t in texts]

    def embed_query(self, text: str) -> List[float]:
        return self._embed(text)


@pytest.fixture()
def isolated_env(tmp_path, monkeypatch):
    db_file = tmp_path / "test_grantready.db"
    chroma_dir = tmp_path / "chroma"
    storage_dir = tmp_path / "storage"

    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("CHROMA_PERSIST_DIRECTORY", str(chroma_dir))
    monkeypatch.setenv("LOCAL_STORAGE_DIRECTORY", str(storage_dir))
    monkeypatch.setenv("SUPABASE_JWT_SECRET", "test-jwt-secret-key-at-least-32-characters-long")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "")
    monkeypatch.setenv("CELERY_TASK_ALWAYS_EAGER", "true")
    monkeypatch.setenv("DEMO_DATA_ENABLED", "false")

    get_settings.cache_clear()
    rag_pipeline._chroma_client = None
    set_custom_embedder(DeterministicTestEmbedder())

    engine = build_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(bind=engine)

    from sqlalchemy.orm import sessionmaker

    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    yield {
        "engine": engine,
        "SessionLocal": TestingSessionLocal,
        "tmp_path": tmp_path,
    }

    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    rag_pipeline._chroma_client = None
    get_settings.cache_clear()


@pytest.fixture()
def db_session(isolated_env):
    db = isolated_env["SessionLocal"]()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def client(isolated_env, monkeypatch):
    import app.database.session as session_mod
    import app.main as main_mod

    monkeypatch.setattr(session_mod, "engine", isolated_env["engine"])
    monkeypatch.setattr(session_mod, "SessionLocal", isolated_env["SessionLocal"])
    monkeypatch.setattr(main_mod, "engine", isolated_env["engine"])

    def override_get_db():
        db = isolated_env["SessionLocal"]()
        try:
            yield db
        finally:
            db.close()

    main_mod.app.dependency_overrides[get_db] = override_get_db
    with TestClient(main_mod.app) as test_client:
        yield test_client
    main_mod.app.dependency_overrides.clear()
