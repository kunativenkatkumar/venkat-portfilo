from datetime import datetime
from typing import Any, List, Optional
import uuid
from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class ProjectUpsert(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = Field(min_length=10, max_length=8000)
    category: str = Field(min_length=2, max_length=120)
    funding_requested: float = Field(ge=0)
    duration_months: int = Field(ge=1, le=120)
    target_beneficiaries: str = Field(min_length=2, max_length=2000)
    estimated_beneficiary_count: Optional[int] = Field(default=None, ge=1)
    involves_minors: bool = False
    involves_food_or_health: bool = False
    involves_construction_or_renovation: bool = False
    extra_attributes: dict[str, Any] = Field(default_factory=dict)


class ProjectOut(ORMModel):
    id: uuid.UUID
    application_id: uuid.UUID
    title: str
    description: str
    category: str
    funding_requested: float
    duration_months: int
    target_beneficiaries: str
    estimated_beneficiary_count: Optional[int] = None
    involves_minors: bool
    involves_food_or_health: bool
    involves_construction_or_renovation: bool
    extra_attributes: dict[str, Any]


class VenueUpsert(BaseModel):
    venue_type: str = Field(
        pattern="^(public|private|rented|community_center|school|other)$"
    )
    venue_name: str = Field(min_length=2, max_length=255)
    address: str = Field(min_length=4, max_length=1000)
    owner_name: Optional[str] = Field(default=None, max_length=255)
    has_written_permission: Optional[bool] = None
    lease_expires_at: Optional[datetime] = None
    capacity: Optional[int] = Field(default=None, ge=1)
    requires_municipal_permit: Optional[bool] = None
    extra_attributes: dict[str, Any] = Field(default_factory=dict)


class VenueOut(ORMModel):
    id: uuid.UUID
    application_id: uuid.UUID
    venue_type: str
    venue_name: str
    address: str
    owner_name: Optional[str] = None
    has_written_permission: Optional[bool] = None
    lease_expires_at: Optional[datetime] = None
    capacity: Optional[int] = None
    requires_municipal_permit: Optional[bool] = None
    extra_attributes: dict[str, Any]


class ApplicationCreate(BaseModel):
    organization_id: uuid.UUID
    grant_id: uuid.UUID
    title: str = Field(min_length=3, max_length=255)
    current_step: int = Field(default=1, ge=1, le=7)
    project: Optional[ProjectUpsert] = None
    venue: Optional[VenueUpsert] = None


class ApplicationUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    grant_id: Optional[uuid.UUID] = None
    current_step: Optional[int] = Field(default=None, ge=1, le=7)
    status: Optional[str] = Field(
        default=None,
        pattern="^(draft|in_progress|incomplete|needs_review|ready_for_submission|submitted)$",
    )
    project: Optional[ProjectUpsert] = None
    venue: Optional[VenueUpsert] = None


class ApplicationRequirementOut(ORMModel):
    id: uuid.UUID
    application_id: uuid.UUID
    requirement_id: uuid.UUID
    guideline_version: str
    applicability: str
    document_status: str
    is_mandatory_effective: bool
    evidence_summary: str
    source_reference: str
    clarification_reason: Optional[str] = None
    rule_evaluation_trace: dict[str, Any]
    is_ai_suggestion: bool
    evaluated_at: datetime
    requirement_name: Optional[str] = None
    requirement_description: Optional[str] = None
    requirement_category: Optional[str] = None
    document_type_code: Optional[str] = None
    approval_status: Optional[str] = None


class ApplicationOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    grant_id: uuid.UUID
    guideline_id: Optional[uuid.UUID] = None
    guideline_version: Optional[str] = None
    created_by: Optional[uuid.UUID] = None
    title: str
    current_step: int
    status: str
    eligibility_status: str
    readiness_score: float
    total_mandatory_count: int
    approved_mandatory_count: int
    missing_mandatory_count: int
    under_review_count: int
    unresolved_conditions_count: int
    submitted_at: Optional[datetime] = None
    last_analyzed_at: Optional[datetime] = None
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    grant_title: Optional[str] = None
    organization_name: Optional[str] = None
    project: Optional[ProjectOut] = None
    venue: Optional[VenueOut] = None


class ReadinessReportOut(BaseModel):
    application_id: uuid.UUID
    application_title: str
    organization_name: str
    grant_title: str
    guideline_version: Optional[str] = None
    readiness_status: str
    eligibility_status: str
    completion_percentage: float
    total_applicable_mandatory: int
    uploaded_documents_count: int
    missing_documents_count: int
    under_review_count: int
    approved_documents_count: int
    unresolved_conditions_count: int
    optional_requirements_count: int
    missing_items: List[ApplicationRequirementOut]
    unresolved_items: List[ApplicationRequirementOut]
    checklist: List[ApplicationRequirementOut]
    eligibility_findings: List[dict[str, Any]]
    citations: List[dict[str, Any]]
    generated_at: datetime


class ApplicationReviewRequest(BaseModel):
    decision: str = Field(pattern="^(approve_ready|request_changes|submit)$")
    notes: str = Field(default="", max_length=3000)
