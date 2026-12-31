from datetime import datetime
from typing import Generic, List, Optional, TypeVar
import uuid
from pydantic import BaseModel, ConfigDict


T = TypeVar("T")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PaginatedResponse(BaseModel, Generic[T]):
    items: List[T]
    total: int
    page: int
    page_size: int


class MessageResponse(BaseModel):
    message: str
    detail: Optional[str] = None


class HealthResponse(BaseModel):
    status: str
    environment: str
    database_dialect: str
    openai_configured: bool
    supabase_configured: bool
    tesseract_available: bool
    celery_eager_mode: bool
    timestamp: datetime


class CitationRef(BaseModel):
    grant_id: uuid.UUID
    guideline_id: uuid.UUID
    guideline_version: str
    page_number: int
    section: str
    chunk_id: str
    original_text: str
    score: Optional[float] = None
