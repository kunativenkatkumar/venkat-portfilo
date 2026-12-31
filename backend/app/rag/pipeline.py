import math
from pathlib import Path
import re
from threading import Lock
from typing import Any, Dict, List, Optional
import uuid
import chromadb
from chromadb.config import Settings as ChromaSettings
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.database.models import GuidelineChunk
from app.services.extraction import ChunkRecord

logger = get_logger(__name__)

_embedder_lock = Lock()
_embedder_instance: Any = None
_chroma_client: Any = None


class LocalEmbeddingFunction:
    """Wrapper around sentence-transformers/all-MiniLM-L6-v2 with explicit cache awareness."""

    def __init__(self, model_name: str) -> None:
        from sentence_transformers import SentenceTransformer

        settings = get_settings()
        cache_dir = Path(settings.chroma_persist_directory).parent / "models"
        cache_dir.mkdir(parents=True, exist_ok=True)
        self.model_name = model_name
        try:
            self.model = SentenceTransformer(
                model_name, cache_folder=str(cache_dir), local_files_only=True
            )
        except Exception:
            self.model = SentenceTransformer(model_name, cache_folder=str(cache_dir))

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        vectors = self.model.encode(texts, normalize_embeddings=True)
        return [v.tolist() for v in vectors]

    def embed_query(self, text: str) -> List[float]:
        vector = self.model.encode([text], normalize_embeddings=True)[0]
        return vector.tolist()


def get_embedder():
    global _embedder_instance
    if _embedder_instance is None:
        with _embedder_lock:
            if _embedder_instance is None:
                settings = get_settings()
                _embedder_instance = LocalEmbeddingFunction(settings.embedding_model)
    return _embedder_instance


def set_custom_embedder(embedder: Any) -> None:
    """Test hook allowing deterministic lightweight embeddings in isolated unit tests."""
    global _embedder_instance
    _embedder_instance = embedder


def get_chroma_collection():
    global _chroma_client
    settings = get_settings()
    if _chroma_client is None:
        persist_dir = Path(settings.chroma_persist_directory)
        persist_dir.mkdir(parents=True, exist_ok=True)
        _chroma_client = chromadb.PersistentClient(
            path=str(persist_dir),
            settings=ChromaSettings(anonymized_telemetry=False),
        )
    return _chroma_client.get_or_create_collection(
        name="grant_guidelines",
        metadata={"hnsw:space": "cosine"},
    )


def index_guideline_chunks(
    db: Session,
    *,
    grant_id: uuid.UUID,
    guideline_id: uuid.UUID,
    guideline_version: str,
    chunks: List[ChunkRecord],
) -> List[GuidelineChunk]:
    """
    Persist guideline chunks in PostgreSQL/SQLite AND embed them into ChromaDB.
    """
    db_chunks: List[GuidelineChunk] = []
    texts: List[str] = []
    ids: List[str] = []
    metadatas: List[Dict[str, Any]] = []

    for ch in chunks:
        chunk_id = f"{guideline_id}_{ch.chunk_index}"
        row = GuidelineChunk(
            grant_id=grant_id,
            guideline_id=guideline_id,
            guideline_version=guideline_version,
            chunk_index=ch.chunk_index,
            chunk_id=chunk_id,
            page_number=ch.page_number,
            section=ch.section,
            content=ch.content,
            token_count=ch.token_count,
        )
        db.add(row)
        db_chunks.append(row)
        texts.append(ch.content)
        ids.append(chunk_id)
        metadatas.append(
            {
                "grant_id": str(grant_id),
                "guideline_id": str(guideline_id),
                "guideline_version": guideline_version,
                "page_number": int(ch.page_number),
                "section": ch.section,
                "chunk_id": chunk_id,
            }
        )

    db.flush()

    if texts:
        try:
            embedder = get_embedder()
            embeddings = embedder.embed_documents(texts)
            collection = get_chroma_collection()
            collection.upsert(
                ids=ids,
                embeddings=embeddings,
                documents=texts,
                metadatas=metadatas,
            )
        except Exception as exc:
            logger.warning("chroma_indexing_warning", error=str(exc), guideline_id=str(guideline_id))

    return db_chunks


def _tokenize_keywords(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9]{2,}", text.lower())
    stop = {"the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "what", "which", "need"}
    return [t for t in tokens if t not in stop]


def _keyword_score(query_tokens: List[str], content: str, section: str) -> float:
    if not query_tokens:
        return 0.0
    haystack = f"{section} {content}".lower()
    hits = sum(1 for tok in set(query_tokens) if tok in haystack)
    tf = sum(haystack.count(tok) for tok in set(query_tokens))
    coverage = hits / max(1, len(set(query_tokens)))
    return min(1.0, 0.7 * coverage + 0.3 * math.tanh(tf / 6.0))


def retrieve_guideline_passages(
    db: Session,
    *,
    grant_id: uuid.UUID,
    query: str,
    guideline_id: Optional[uuid.UUID] = None,
    guideline_version: Optional[str] = None,
    top_k: int = 6,
) -> List[Dict[str, Any]]:
    """
    Hybrid semantic + keyword retrieval strictly scoped to a single grant_id (and optional guideline_id/version).
    Never mixes unrelated grant guidelines.
    """
    stmt = select(GuidelineChunk).where(GuidelineChunk.grant_id == grant_id)
    if guideline_id is not None:
        stmt = stmt.where(GuidelineChunk.guideline_id == guideline_id)
    if guideline_version is not None:
        stmt = stmt.where(GuidelineChunk.guideline_version == guideline_version)
    db_rows = list(db.scalars(stmt).all())
    if not db_rows:
        return []

    chunk_map = {row.chunk_id: row for row in db_rows}
    semantic_scores: Dict[str, float] = {}

    try:
        embedder = get_embedder()
        q_vec = embedder.embed_query(query)
        collection = get_chroma_collection()
        where_filter: Dict[str, Any] = {"grant_id": str(grant_id)}
        if guideline_id is not None:
            where_filter = {
                "$and": [
                    {"grant_id": str(grant_id)},
                    {"guideline_id": str(guideline_id)},
                ]
            }
        elif guideline_version is not None:
            where_filter = {
                "$and": [
                    {"grant_id": str(grant_id)},
                    {"guideline_version": guideline_version},
                ]
            }
        n_results = min(len(db_rows), max(top_k * 2, 10))
        res = collection.query(
            query_embeddings=[q_vec],
            n_results=n_results,
            where=where_filter,
        )
        res_ids = (res.get("ids") or [[]])[0]
        res_dists = (res.get("distances") or [[]])[0]
        for cid, dist in zip(res_ids, res_dists):
            if cid in chunk_map:
                semantic_scores[cid] = max(0.0, 1.0 - float(dist))
    except Exception as exc:
        logger.warning("semantic_retrieval_fallback_to_keyword", error=str(exc))

    q_tokens = _tokenize_keywords(query)
    scored: List[tuple[float, GuidelineChunk]] = []
    for row in db_rows:
        sem = semantic_scores.get(row.chunk_id, 0.0)
        kw = _keyword_score(q_tokens, row.content, row.section)
        combined = (0.65 * sem + 0.35 * kw) if semantic_scores else kw
        scored.append((combined, row))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    results: List[Dict[str, Any]] = []
    for score, row in scored[:top_k]:
        results.append(
            {
                "grant_id": row.grant_id,
                "guideline_id": row.guideline_id,
                "guideline_version": row.guideline_version,
                "page_number": row.page_number,
                "section": row.section,
                "chunk_id": row.chunk_id,
                "original_text": row.content,
                "score": round(float(score), 4),
            }
        )
    return results
