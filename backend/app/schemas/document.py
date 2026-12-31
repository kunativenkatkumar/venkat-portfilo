from datetime import datetime
from typing import Any, List, Optional
import uuid
from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class DocumentReviewCreate(BaseModel):
    decision: str = Field(pattern="^(approved|rejected|needs_review)$")
    comments: str = Field(default="", max_length=3000)


class DocumentReviewOut(ORMModel):
    id: uuid.UUID
    document_id: uuid.UUID
    reviewer_id: Optional[uuid.UUID] = None
    reviewer_type: str
    decision: str
    comments: str
    findings: dict[str, Any]
    created_at: datetime


class UploadedDocumentOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    application_id: uuid.UUID
    application_requirement_id: Optional[uuid.UUID] = None
    uploaded_by: Optional[uuid.UUID] = None
    file_name: str
    mime_type: str
    file_size_bytes: int
    checksum_sha256: str
    version: int
    parent_document_id: Optional[uuid.UUID] = None
    is_latest: bool
    status: str
    predicted_category: Optional[str] = None
    classification_confidence: Optional[float] = None
    extracted_text_preview: Optional[str] = None
    readability_score: Optional[float] = None
    detected_expiry_date: Optional[datetime] = None
    needs_human_review: bool
    verification_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    reviews: List[DocumentReviewOut] = []


class SignedDownloadOut(BaseModel):
    download_url: str
    expires_in_seconds: int
