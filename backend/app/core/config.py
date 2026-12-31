from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "GrantReady AI"
    environment: str = "development"
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    demo_data_enabled: bool = True

    # OpenAI / LangChain
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    # Supabase Auth & Storage
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_anon_key: str = ""
    supabase_jwt_secret: str = "grantready-dev-local-jwt-secret-change-in-production-32bytes"
    supabase_storage_bucket: str = "grantready-documents"

    # Database
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'data' / 'grantready.db').as_posix()}"

    # Redis & Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_task_always_eager: bool = True

    # RAG & Storage
    chroma_persist_directory: str = str(BACKEND_DIR / "data" / "chroma")
    local_storage_directory: str = str(BACKEND_DIR / "data" / "storage")
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    tesseract_cmd: str = "tesseract"
    max_upload_size_mb: int = 25

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_supabase_auth_configured(self) -> bool:
        return bool(
            self.supabase_url
            and "your-project-ref" not in self.supabase_url
            and self.supabase_service_role_key
            and "your-supabase" not in self.supabase_service_role_key
        )

    @property
    def is_supabase_storage_configured(self) -> bool:
        return self.is_supabase_auth_configured

    @property
    def is_openai_configured(self) -> bool:
        return bool(
            self.openai_api_key
            and "your-openai" not in self.openai_api_key
            and self.openai_api_key.startswith("sk-")
        )

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    Path(settings.chroma_persist_directory).mkdir(parents=True, exist_ok=True)
    Path(settings.local_storage_directory).mkdir(parents=True, exist_ok=True)
    if settings.is_sqlite:
        db_path = settings.database_url.replace("sqlite:///", "")
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    return settings
