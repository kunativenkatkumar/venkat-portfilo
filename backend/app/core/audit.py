import uuid
from typing import Any, Optional
from sqlalchemy.orm import Session

from app.database.models import AuditLog, Notification


def record_audit_log(
    db: Session,
    *,
    action: str,
    resource_type: str,
    resource_id: str | uuid.UUID | None = None,
    organization_id: uuid.UUID | None = None,
    actor_id: uuid.UUID | None = None,
    actor_email: str | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        organization_id=organization_id,
        actor_id=actor_id,
        actor_email=actor_email,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id else None,
        details=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    return entry


def create_notification(
    db: Session,
    *,
    user_id: uuid.UUID,
    title: str,
    message: str,
    category: str = "info",
    organization_id: uuid.UUID | None = None,
    link: Optional[str] = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        organization_id=organization_id,
        title=title,
        message=message,
        category=category,
        link=link,
    )
    db.add(notif)
    return notif
