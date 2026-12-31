from datetime import datetime, timezone
from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.config import get_settings
from app.core.security import (
    ALLOWED_GUIDELINE_EXTENSIONS,
    get_client_ip,
    get_current_user,
    require_roles,
    validate_uploaded_file,
)
from app.database.models import (
    Grant,
    GrantGuideline,
    Profile,
    Requirement,
    RequirementCondition,
)
from app.database.session import get_db
from app.schemas.common import MessageResponse, PaginatedResponse
from app.schemas.grant import (
    GrantCreate,
    GrantGuidelineOut,
    GrantOut,
    GrantUpdate,
    RequirementCreate,
    RequirementOut,
    RequirementUpdate,
)
from app.services.storage import StorageService
from app.workers.celery_app import process_guideline_task

router = APIRouter(tags=["Grants & Guidelines"])


def _serialize_grant(db: Session, grant: Grant) -> GrantOut:
    guidelines = list(
        db.scalars(
            select(GrantGuideline)
            .where(GrantGuideline.grant_id == grant.id)
            .order_by(GrantGuideline.upload_date.desc())
        ).all()
    )
    reqs = list(
        db.scalars(
            select(Requirement)
            .where(Requirement.grant_id == grant.id, Requirement.is_active.is_(True))
            .order_by(Requirement.created_at.asc())
        ).all()
    )
    return GrantOut(
        id=grant.id,
        title=grant.title,
        funding_organization=grant.funding_organization,
        description=grant.description,
        funding_amount=grant.funding_amount,
        min_funding=grant.min_funding,
        max_funding=grant.max_funding,
        eligibility_criteria=grant.eligibility_criteria or {},
        application_deadline=grant.application_deadline,
        geographic_restrictions=grant.geographic_restrictions or [],
        project_categories=grant.project_categories or [],
        status=grant.status,
        is_demo=grant.is_demo,
        created_at=grant.created_at,
        updated_at=grant.updated_at,
        guidelines=[GrantGuidelineOut.model_validate(g) for g in guidelines],
        requirements=[RequirementOut.model_validate(r) for r in reqs],
    )


@router.get("/grants", response_model=PaginatedResponse[GrantOut])
def list_grants(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(Grant).where(Grant.deleted_at.is_(None))
    if status_filter:
        stmt = stmt.where(Grant.status == status_filter)
    if search:
        like_term = f"%{search.strip()}%"
        stmt = stmt.where(
            Grant.title.ilike(like_term) | Grant.funding_organization.ilike(like_term) | Grant.description.ilike(like_term)
        )

    all_matching = list(db.scalars(stmt.order_by(Grant.created_at.desc())).all())
    if category:
        cat_low = category.lower().strip()
        all_matching = [
            g for g in all_matching if any(cat_low in str(c).lower() for c in (g.project_categories or []))
        ]

    total = len(all_matching)
    start = (page - 1) * page_size
    page_items = all_matching[start : start + page_size]
    return PaginatedResponse[GrantOut](
        items=[_serialize_grant(db, g) for g in page_items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/grants/{grant_id}", response_model=GrantOut)
def get_grant(grant_id: uuid.UUID, db: Session = Depends(get_db)):
    grant = db.scalar(select(Grant).where(Grant.id == grant_id, Grant.deleted_at.is_(None)))
    if not grant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grant not found.")
    return _serialize_grant(db, grant)


@router.post("/grants", response_model=GrantOut, status_code=status.HTTP_201_CREATED)
def create_grant(
    payload: GrantCreate,
    request: Request,
    current_user: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    if payload.max_funding < payload.min_funding:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="max_funding must be greater than or equal to min_funding.",
        )
    grant = Grant(
        **payload.model_dump(),
        created_by=current_user.id,
    )
    db.add(grant)
    db.flush()
    record_audit_log(
        db,
        action="grant.created",
        resource_type="grant",
        resource_id=grant.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"title": grant.title},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(grant)
    return _serialize_grant(db, grant)


@router.put("/grants/{grant_id}", response_model=GrantOut)
def update_grant(
    grant_id: uuid.UUID,
    payload: GrantUpdate,
    request: Request,
    current_user: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    grant = db.scalar(select(Grant).where(Grant.id == grant_id, Grant.deleted_at.is_(None)))
    if not grant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grant not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(grant, field, val)
    record_audit_log(
        db,
        action="grant.updated",
        resource_type="grant",
        resource_id=grant.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(grant)
    return _serialize_grant(db, grant)


@router.post("/grants/{grant_id}/guidelines", response_model=GrantGuidelineOut, status_code=status.HTTP_201_CREATED)
async def upload_grant_guideline(
    grant_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(default="Official Grant Guidelines"),
    version: Optional[str] = Form(default=None),
    effective_date: Optional[datetime] = Form(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    grant = db.scalar(select(Grant).where(Grant.id == grant_id, Grant.deleted_at.is_(None)))
    if not grant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grant not found.")

    raw_bytes = await file.read()
    safe_name, sha256_hex = validate_uploaded_file(
        file.filename or "guideline.pdf",
        raw_bytes,
        allowed_extensions=ALLOWED_GUIDELINE_EXTENSIONS,
    )

    existing_count = db.scalar(
        select(func.count(GrantGuideline.id)).where(GrantGuideline.grant_id == grant.id)
    ) or 0
    resolved_version = (version or f"{existing_count + 1}.0").strip()

    duplicate_version = db.scalar(
        select(GrantGuideline).where(
            GrantGuideline.grant_id == grant.id,
            GrantGuideline.version == resolved_version,
        )
    )
    if duplicate_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Guideline version '{resolved_version}' already exists for this grant. Historical versions are preserved.",
        )

    storage = StorageService()
    mime_type = file.content_type or (
        "application/pdf" if safe_name.lower().endswith(".pdf") else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    storage_path = storage.save_bytes(
        folder=f"guidelines/{grant.id}",
        filename=safe_name,
        content=raw_bytes,
        mime_type=mime_type,
    )

    is_admin = current_user.role in ("super_admin", "grant_reviewer")
    guideline = GrantGuideline(
        grant_id=grant.id,
        version=resolved_version,
        title=title.strip() or safe_name,
        effective_date=effective_date or datetime.now(timezone.utc),
        file_path=storage_path,
        file_name=safe_name,
        file_size_bytes=len(raw_bytes),
        mime_type=mime_type,
        checksum_sha256=sha256_hex,
        processing_status="pending",
        approval_status="approved" if is_admin else "pending",
        approved_by=current_user.id if is_admin else None,
        approved_at=datetime.now(timezone.utc) if is_admin else None,
        uploaded_by=current_user.id,
    )
    db.add(guideline)
    db.flush()

    record_audit_log(
        db,
        action="guideline.uploaded",
        resource_type="grant_guideline",
        resource_id=guideline.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"grant_id": str(grant.id), "version": resolved_version, "file_name": safe_name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(guideline)

    # Trigger RAG ingestion pipeline via Celery (eager in single-process dev mode, async via Redis worker in prod)
    process_guideline_task.delay(str(guideline.id))
    db.refresh(guideline)
    return GrantGuidelineOut.model_validate(guideline)


@router.get("/guidelines/{guideline_id}/status", response_model=GrantGuidelineOut)
def get_guideline_status(guideline_id: uuid.UUID, db: Session = Depends(get_db)):
    guideline = db.scalar(select(GrantGuideline).where(GrantGuideline.id == guideline_id))
    if not guideline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Guideline not found.")
    return GrantGuidelineOut.model_validate(guideline)


@router.post("/guidelines/{guideline_id}/approve", response_model=GrantGuidelineOut)
def approve_guideline(
    guideline_id: uuid.UUID,
    request: Request,
    current_user: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    guideline = db.scalar(select(GrantGuideline).where(GrantGuideline.id == guideline_id))
    if not guideline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Guideline not found.")
    guideline.approval_status = "approved"
    guideline.approved_by = current_user.id
    guideline.approved_at = datetime.now(timezone.utc)
    record_audit_log(
        db,
        action="guideline.approved",
        resource_type="grant_guideline",
        resource_id=guideline.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(guideline)
    return GrantGuidelineOut.model_validate(guideline)


@router.post("/grants/{grant_id}/requirements", response_model=RequirementOut, status_code=status.HTTP_201_CREATED)
def create_authoritative_requirement(
    grant_id: uuid.UUID,
    payload: RequirementCreate,
    request: Request,
    current_user: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    guideline = db.scalar(
        select(GrantGuideline).where(
            GrantGuideline.id == payload.guideline_id,
            GrantGuideline.grant_id == grant_id,
        )
    )
    if not guideline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Guideline not found for this grant.")

    req = Requirement(
        grant_id=grant_id,
        guideline_id=guideline.id,
        guideline_version=guideline.version,
        name=payload.name.strip(),
        description=payload.description.strip(),
        document_type_code=payload.document_type_code.strip(),
        category=payload.category,
        origin="admin_authoritative",
        approval_status="approved",
        approved_by=current_user.id,
        approved_at=datetime.now(timezone.utc),
        source_reference=payload.source_reference,
        source_page=payload.source_page,
        source_excerpt=payload.source_excerpt,
        rule_version=1,
        is_active=True,
    )
    db.add(req)
    db.flush()
    for cond in payload.conditions:
        db.add(
            RequirementCondition(
                requirement_id=req.id,
                rule_version=1,
                logic_operator=cond.logic_operator,
                condition_expression=cond.condition_expression,
                description=cond.description,
                created_by=current_user.id,
            )
        )
    record_audit_log(
        db,
        action="requirement.created",
        resource_type="requirement",
        resource_id=req.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"name": req.name, "guideline_version": guideline.version},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(req)
    return RequirementOut.model_validate(req)


@router.put("/requirements/{requirement_id}", response_model=RequirementOut)
def update_or_approve_requirement(
    requirement_id: uuid.UUID,
    payload: RequirementUpdate,
    request: Request,
    current_user: Profile = Depends(require_roles("super_admin", "grant_reviewer")),
    db: Session = Depends(get_db),
):
    req = db.scalar(select(Requirement).where(Requirement.id == requirement_id))
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found.")

    update_data = payload.model_dump(exclude_unset=True, exclude={"conditions"})
    for field, val in update_data.items():
        setattr(req, field, val)

    if payload.approval_status == "approved":
        req.approved_by = current_user.id
        req.approved_at = datetime.now(timezone.utc)
        req.origin = "admin_authoritative"

    if payload.conditions is not None:
        req.rule_version += 1
        for old_cond in list(req.conditions):
            db.delete(old_cond)
        db.flush()
        for cond in payload.conditions:
            db.add(
                RequirementCondition(
                    requirement_id=req.id,
                    rule_version=req.rule_version,
                    logic_operator=cond.logic_operator,
                    condition_expression=cond.condition_expression,
                    description=cond.description,
                    created_by=current_user.id,
                )
            )

    record_audit_log(
        db,
        action="requirement.updated",
        resource_type="requirement",
        resource_id=req.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"rule_version": req.rule_version, "approval_status": req.approval_status},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(req)
    return RequirementOut.model_validate(req)


@router.delete("/requirements/{requirement_id}", response_model=MessageResponse)
def deactivate_requirement(
    requirement_id: uuid.UUID,
    request: Request,
    current_user: Profile = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    req = db.scalar(select(Requirement).where(Requirement.id == requirement_id))
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found.")
    req.is_active = False
    record_audit_log(
        db,
        action="requirement.deactivated",
        resource_type="requirement",
        resource_id=req.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return MessageResponse(message="Requirement deactivated.")
