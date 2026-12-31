from datetime import datetime
from typing import Any, List, Optional
import uuid
from pydantic import BaseModel

from app.schemas.common import ORMModel


class AgentEvidenceOut(ORMModel):
    id: uuid.UUID
    agent_run_id: uuid.UUID
    agent_name: str
    claim_type: str
    finding: str
    confidence: float
    grant_id: Optional[uuid.UUID] = None
    guideline_id: Optional[uuid.UUID] = None
    guideline_version: Optional[str] = None
    page_number: Optional[int] = None
    section: Optional[str] = None
    chunk_id: Optional[str] = None
    source_excerpt: Optional[str] = None
    is_verified_rule: bool
    created_at: datetime


class AgentRunOut(ORMModel):
    id: uuid.UUID
    organization_id: Optional[uuid.UUID] = None
    application_id: Optional[uuid.UUID] = None
    grant_id: Optional[uuid.UUID] = None
    workflow_name: str
    celery_task_id: Optional[str] = None
    status: str
    current_node: Optional[str] = None
    attempt_count: int
    input_state: dict[str, Any]
    output_state: dict[str, Any]
    agent_logs: List[dict[str, Any]]
    error_message: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    evidences: List[AgentEvidenceOut] = []


class AnalyzeTriggerResponse(BaseModel):
    agent_run_id: uuid.UUID
    job_id: Optional[str] = None
    status: str
    message: str
