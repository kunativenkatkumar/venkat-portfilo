from datetime import datetime
from typing import Any, Optional
import uuid
from app.schemas.common import ORMModel


class NotificationOut(ORMModel):
    id: uuid.UUID
    user_id: uuid.UUID
    organization_id: Optional[uuid.UUID] = None
    title: str
    message: str
    category: str
    link: Optional[str] = None
    is_read: bool
    created_at: datetime


class AuditLogOut(ORMModel):
    id: uuid.UUID
    organization_id: Optional[uuid.UUID] = None
    actor_id: Optional[uuid.UUID] = None
    actor_email: Optional[str] = None
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    details: dict[str, Any]
    ip_address: Optional[str] = None
    created_at: datetime
