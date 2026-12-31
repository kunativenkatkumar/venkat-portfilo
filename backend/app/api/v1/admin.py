from typing import List
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.organizations import _serialize_org
from app.core.audit import record_audit_log
from app.core.config import get_settings
from app.core.security import get_client_ip, require_roles
from app.database.models import (
    AgentRun,
    Application,
    AuditLog,
    Grant,
    GrantGuideline,
    Organization,
    Profile,
    Requirement,
)
from app.database.session import get_db
from app.schemas.agent import AgentRunOut
from app.schemas.auth import AdminUserRoleUpdate, ProfileOut
from app.schemas.grant import GrantGuidelineOut, RequirementOut
from app.schemas.notification import AuditLogOut
from app.schemas.organization import OrganizationOut
from app.services.extraction import is_tesseract_available

router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get("/overview")
def get_admin_overview(
    _admin: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    return {
        "users_count": db.scalar(select(func.count(Profile.id)).where(Profile.deleted_at.is_(None))) or 0,
        "organizations_count": db.scalar(select(func.count(Organization.id)).where(Organization.deleted_at.is_(None))) or 0,
        "grants_count": db.scalar(select(func.count(Grant.id)).where(Grant.deleted_at.is_(None))) or 0,
        "applications_count": db.scalar(select(func.count(Application.id)).where(Application.deleted_at.is_(None))) or 0,
        "pending_guidelines_count": db.scalar(select(func.count(GrantGuideline.id)).where(GrantGuideline.approval_status == "pending")) or 0,
        "pending_requirements_count": db.scalar(select(func.count(Requirement.id)).where(Requirement.approval_status == "pending", Requirement.is_active.is_(True))) or 0,
        "failed_agent_runs_count": db.scalar(select(func.count(AgentRun.id)).where(AgentRun.status == "failed")) or 0,
    }


@router.get("/users", response_model=List[ProfileOut])
def admin_list_users(
    _admin: Profile = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    users = list(db.scalars(select(Profile).where(Profile.deleted_at.is_(None)).order_by(Profile.created_at.desc())).all())
    return [ProfileOut.model_validate(u) for u in users]


@router.put("/users/{user_id}", response_model=ProfileOut)
def admin_update_user(
    user_id: uuid.UUID,
    payload: AdminUserRoleUpdate,
    request: Request,
    admin: Profile = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    user = db.scalar(select(Profile).where(Profile.id == user_id, Profile.deleted_at.is_(None)))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    record_audit_log(
        db,
        action="admin.user_updated",
        resource_type="profile",
        resource_id=user.id,
        actor_id=admin.id,
        actor_email=admin.email,
        details={"role": user.role, "is_active": user.is_active},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return ProfileOut.model_validate(user)


@router.get("/organizations", response_model=List[OrganizationOut])
def admin_list_organizations(
    _admin: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    orgs = list(db.scalars(select(Organization).where(Organization.deleted_at.is_(None)).order_by(Organization.created_at.desc())).all())
    return [_serialize_org(db, o) for o in orgs]


@router.get("/guidelines", response_model=List[GrantGuidelineOut])
def admin_list_guidelines(
    _admin: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    rows = list(db.scalars(select(GrantGuideline).order_by(GrantGuideline.upload_date.desc())).all())
    return [GrantGuidelineOut.model_validate(g) for g in rows]


@router.get("/requirements", response_model=List[RequirementOut])
def admin_list_requirements(
    _admin: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(
            select(Requirement)
            .where(Requirement.is_active.is_(True))
            .order_by(Requirement.approval_status.asc(), Requirement.created_at.desc())
        ).all()
    )
    return [RequirementOut.model_validate(r) for r in rows]


@router.get("/agent-runs", response_model=List[AgentRunOut])
def admin_list_agent_runs(
    _admin: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    runs = list(db.scalars(select(AgentRun).order_by(AgentRun.created_at.desc()).limit(100)).all())
    return [AgentRunOut.model_validate(r) for r in runs]


@router.get("/audit-logs", response_model=List[AuditLogOut])
def admin_list_audit_logs(
    _admin: Profile = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    logs = list(db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(200)).all())
    return [AuditLogOut.model_validate(l) for l in logs]


@router.get("/system-settings")
def admin_system_settings(
    _admin: Profile = Depends(require_roles("super_admin")),
):
    settings = get_settings()
    return {
        "app_name": settings.app_name,
        "environment": settings.environment,
        "openai_model": settings.openai_model,
        "openai_configured": settings.is_openai_configured,
        "supabase_auth_configured": settings.is_supabase_auth_configured,
        "supabase_storage_configured": settings.is_supabase_storage_configured,
        "database_dialect": "sqlite" if settings.is_sqlite else "postgresql",
        "celery_task_always_eager": settings.celery_task_always_eager,
        "embedding_model": settings.embedding_model,
        "tesseract_available": is_tesseract_available(),
        "demo_data_enabled": settings.demo_data_enabled,
        "max_upload_size_mb": settings.max_upload_size_mb,
    }
