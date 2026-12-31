from datetime import datetime
from typing import Any, List, Optional
import uuid
from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class GrantCreate(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    funding_organization: str = Field(min_length=2, max_length=255)
    description: str = Field(min_length=10, max_length=10000)
    funding_amount: float = Field(ge=0)
    min_funding: float = Field(ge=0)
    max_funding: float = Field(ge=0)
    eligibility_criteria: dict[str, Any] = Field(default_factory=dict)
    application_deadline: Optional[datetime] = None
    geographic_restrictions: List[str] = Field(default_factory=list)
    project_categories: List[str] = Field(default_factory=list)
    status: str = Field(default="draft", pattern="^(draft|active|closed|archived)$")
    is_demo: bool = False


class GrantUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    funding_organization: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, min_length=10, max_length=10000)
    funding_amount: Optional[float] = Field(default=None, ge=0)
    min_funding: Optional[float] = Field(default=None, ge=0)
    max_funding: Optional[float] = Field(default=None, ge=0)
    eligibility_criteria: Optional[dict[str, Any]] = None
    application_deadline: Optional[datetime] = None
    geographic_restrictions: Optional[List[str]] = None
    project_categories: Optional[List[str]] = None
    status: Optional[str] = Field(default=None, pattern="^(draft|active|closed|archived)$")


class GrantGuidelineOut(ORMModel):
    id: uuid.UUID
    grant_id: uuid.UUID
    version: str
    title: str
    upload_date: datetime
    effective_date: Optional[datetime] = None
    file_name: str
    file_size_bytes: int
    mime_type: str
    checksum_sha256: str
    processing_status: str
    processing_error: Optional[str] = None
    approval_status: str
    approved_by: Optional[uuid.UUID] = None
    approved_at: Optional[datetime] = None
    page_count: int
    ocr_used: bool


class RequirementConditionCreate(BaseModel):
    logic_operator: str = Field(default="AND", pattern="^(AND|OR)$")
    condition_expression: dict[str, Any]
    description: str = ""


class RequirementConditionOut(ORMModel):
    id: uuid.UUID
    requirement_id: uuid.UUID
    rule_version: int
    logic_operator: str
    condition_expression: dict[str, Any]
    description: str
    created_at: datetime


class RequirementCreate(BaseModel):
    guideline_id: uuid.UUID
    name: str = Field(min_length=2, max_length=255)
    description: str = Field(min_length=2, max_length=5000)
    document_type_code: str = Field(min_length=2, max_length=100)
    category: str = Field(default="mandatory", pattern="^(mandatory|conditional|optional)$")
    source_reference: str = ""
    source_page: Optional[int] = None
    source_excerpt: Optional[str] = None
    conditions: List[RequirementConditionCreate] = Field(default_factory=list)


class RequirementUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, min_length=2, max_length=5000)
    document_type_code: Optional[str] = Field(default=None, min_length=2, max_length=100)
    category: Optional[str] = Field(default=None, pattern="^(mandatory|conditional|optional)$")
    approval_status: Optional[str] = Field(default=None, pattern="^(pending|approved|rejected)$")
    source_reference: Optional[str] = None
    source_page: Optional[int] = None
    source_excerpt: Optional[str] = None
    is_active: Optional[bool] = None
    conditions: Optional[List[RequirementConditionCreate]] = None


class RequirementOut(ORMModel):
    id: uuid.UUID
    grant_id: uuid.UUID
    guideline_id: uuid.UUID
    guideline_version: str
    name: str
    description: str
    document_type_code: str
    category: str
    origin: str
    approval_status: str
    approved_by: Optional[uuid.UUID] = None
    approved_at: Optional[datetime] = None
    source_reference: str
    source_page: Optional[int] = None
    source_excerpt: Optional[str] = None
    rule_version: int
    is_active: bool
    conditions: List[RequirementConditionOut] = []


class GrantOut(ORMModel):
    id: uuid.UUID
    title: str
    funding_organization: str
    description: str
    funding_amount: float
    min_funding: float
    max_funding: float
    eligibility_criteria: dict[str, Any]
    application_deadline: Optional[datetime] = None
    geographic_restrictions: List[str]
    project_categories: List[str]
    status: str
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    guidelines: List[GrantGuidelineOut] = []
    requirements: List[RequirementOut] = []
