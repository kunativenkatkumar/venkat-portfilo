from datetime import datetime, timezone
from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import create_notification, record_audit_log
from app.core.security import (
    ORG_EDITOR_ROLES,
    REVIEWER_ROLES,
    get_client_ip,
    get_current_user,
    validate_uploaded_file,
    verify_org_membership,
)
from app.database.models import (
    AgentEvidence,
    AgentRun,
    Application,
    ApplicationRequirement,
    AuditLog,
    DocumentReview,
    Grant,
    GrantGuideline,
    Organization,
    OrganizationMember,
    Profile,
    Project,
    Requirement,
    UploadedDocument,
    Venue,
)
from app.database.session import get_db
from app.rules.engine import compute_readiness_metrics
from app.schemas.agent import AnalyzeTriggerResponse
from app.schemas.application import (
    ApplicationCreate,
    ApplicationOut,
    ApplicationRequirementOut,
    ApplicationReviewRequest,
    ApplicationUpdate,
    ProjectOut,
    ReadinessReportOut,
    VenueOut,
)
from app.schemas.document import DocumentReviewOut, UploadedDocumentOut
from app.schemas.notification import AuditLogOut
from app.services.document_verifier import verify_uploaded_document_content
from app.services.pdf_report import generate_readiness_pdf
from app.services.storage import StorageService
from app.workers.celery_app import run_compliance_pipeline_task

router = APIRouter(prefix="/applications", tags=["Applications"])


def _get_accessible_application(
    db: Session,
    user: Profile,
    application_id: uuid.UUID,
    allowed_org_roles: Optional[set[str]] = None,
) -> Application:
    app_obj = db.scalar(
        select(Application).where(Application.id == application_id, Application.deleted_at.is_(None))
    )
    if not app_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    if user.role not in REVIEWER_ROLES:
        verify_org_membership(db, user, app_obj.organization_id, allowed_org_roles=allowed_org_roles)
    return app_obj


def _serialize_application(db: Session, app_obj: Application) -> ApplicationOut:
    org = db.scalar(select(Organization).where(Organization.id == app_obj.organization_id))
    grant = db.scalar(select(Grant).where(Grant.id == app_obj.grant_id))
    project = db.scalar(select(Project).where(Project.application_id == app_obj.id))
    venue = db.scalar(select(Venue).where(Venue.application_id == app_obj.id))
    return ApplicationOut(
        id=app_obj.id,
        organization_id=app_obj.organization_id,
        grant_id=app_obj.grant_id,
        guideline_id=app_obj.guideline_id,
        guideline_version=app_obj.guideline_version,
        created_by=app_obj.created_by,
        title=app_obj.title,
        current_step=app_obj.current_step,
        status=app_obj.status,
        eligibility_status=app_obj.eligibility_status,
        readiness_score=app_obj.readiness_score,
        total_mandatory_count=app_obj.total_mandatory_count,
        approved_mandatory_count=app_obj.approved_mandatory_count,
        missing_mandatory_count=app_obj.missing_mandatory_count,
        under_review_count=app_obj.under_review_count,
        unresolved_conditions_count=app_obj.unresolved_conditions_count,
        submitted_at=app_obj.submitted_at,
        last_analyzed_at=app_obj.last_analyzed_at,
        is_demo=app_obj.is_demo,
        created_at=app_obj.created_at,
        updated_at=app_obj.updated_at,
        grant_title=grant.title if grant else None,
        organization_name=org.name if org else None,
        project=ProjectOut.model_validate(project) if project else None,
        venue=VenueOut.model_validate(venue) if venue else None,
    )


def _serialize_checklist_item(db: Session, item: ApplicationRequirement) -> ApplicationRequirementOut:
    req = db.scalar(select(Requirement).where(Requirement.id == item.requirement_id))
    return ApplicationRequirementOut(
        id=item.id,
        application_id=item.application_id,
        requirement_id=item.requirement_id,
        guideline_version=item.guideline_version,
        applicability=item.applicability,
        document_status=item.document_status,
        is_mandatory_effective=item.is_mandatory_effective,
        evidence_summary=item.evidence_summary,
        source_reference=item.source_reference,
        clarification_reason=item.clarification_reason,
        rule_evaluation_trace=item.rule_evaluation_trace or {},
        is_ai_suggestion=item.is_ai_suggestion,
        evaluated_at=item.evaluated_at,
        requirement_name=req.name if req else None,
        requirement_description=req.description if req else None,
        requirement_category=req.category if req else None,
        document_type_code=req.document_type_code if req else None,
        approval_status=req.approval_status if req else None,
    )


def sync_application_readiness_counters(db: Session, app_obj: Application) -> dict:
    checklist = list(
        db.scalars(
            select(ApplicationRequirement).where(ApplicationRequirement.application_id == app_obj.id)
        ).all()
    )
    metrics = compute_readiness_metrics(
        checklist,
        eligibility_status=app_obj.eligibility_status,
        current_status=app_obj.status,
    )
    app_obj.readiness_score = metrics["completion_percentage"]
    app_obj.total_mandatory_count = metrics["total_mandatory_count"]
    app_obj.approved_mandatory_count = metrics["approved_mandatory_count"]
    app_obj.missing_mandatory_count = metrics["missing_mandatory_count"]
    app_obj.under_review_count = metrics["under_review_count"]
    app_obj.unresolved_conditions_count = metrics["unresolved_conditions_count"]
    if app_obj.status != "submitted":
        app_obj.status = metrics["readiness_status"]
    return metrics


@router.post("", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application(
    payload: ApplicationCreate,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_org_membership(db, current_user, payload.organization_id, allowed_org_roles=ORG_EDITOR_ROLES)
    org = db.scalar(select(Organization).where(Organization.id == payload.organization_id, Organization.deleted_at.is_(None)))
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")
    grant = db.scalar(select(Grant).where(Grant.id == payload.grant_id, Grant.deleted_at.is_(None)))
    if not grant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grant not found.")

    latest_guideline = db.scalar(
        select(GrantGuideline)
        .where(GrantGuideline.grant_id == grant.id)
        .order_by(GrantGuideline.upload_date.desc())
    )

    app_obj = Application(
        organization_id=org.id,
        grant_id=grant.id,
        guideline_id=latest_guideline.id if latest_guideline else None,
        guideline_version=latest_guideline.version if latest_guideline else None,
        created_by=current_user.id,
        title=payload.title.strip(),
        current_step=payload.current_step,
        status="draft",
        is_demo=grant.is_demo,
    )
    db.add(app_obj)
    db.flush()

    if payload.project:
        db.add(Project(application_id=app_obj.id, **payload.project.model_dump()))
    if payload.venue:
        db.add(Venue(application_id=app_obj.id, **payload.venue.model_dump()))

    record_audit_log(
        db,
        action="application.created",
        resource_type="application",
        resource_id=app_obj.id,
        organization_id=org.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"title": app_obj.title, "grant_id": str(grant.id)},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(app_obj)
    return _serialize_application(db, app_obj)


@router.get("", response_model=List[ApplicationOut])
def list_applications(
    organization_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Application).where(Application.deleted_at.is_(None))
    if organization_id is not None:
        if current_user.role not in REVIEWER_ROLES:
            verify_org_membership(db, current_user, organization_id)
        stmt = stmt.where(Application.organization_id == organization_id)
    elif current_user.role not in REVIEWER_ROLES:
        org_ids = list(
            db.scalars(
                select(OrganizationMember.organization_id).where(
                    OrganizationMember.user_id == current_user.id,
                    OrganizationMember.deleted_at.is_(None),
                )
            ).all()
        )
        if not org_ids:
            return []
        stmt = stmt.where(Application.organization_id.in_(org_ids))

    rows = list(db.scalars(stmt.order_by(Application.updated_at.desc())).all())
    return [_serialize_application(db, a) for a in rows]


@router.get("/{application_id}", response_model=ApplicationOut)
def get_application(
    application_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    return _serialize_application(db, app_obj)


@router.put("/{application_id}", response_model=ApplicationOut)
def update_application(
    application_id: uuid.UUID,
    payload: ApplicationUpdate,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id, allowed_org_roles=ORG_EDITOR_ROLES)

    if payload.title is not None:
        app_obj.title = payload.title.strip()
    if payload.grant_id is not None and payload.grant_id != app_obj.grant_id:
        grant = db.scalar(select(Grant).where(Grant.id == payload.grant_id, Grant.deleted_at.is_(None)))
        if not grant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Grant not found.")
        app_obj.grant_id = grant.id
        latest_g = db.scalar(
            select(GrantGuideline)
            .where(GrantGuideline.grant_id == grant.id)
            .order_by(GrantGuideline.upload_date.desc())
        )
        app_obj.guideline_id = latest_g.id if latest_g else None
        app_obj.guideline_version = latest_g.version if latest_g else None
    if payload.current_step is not None:
        app_obj.current_step = payload.current_step
    if payload.status is not None and payload.status != "ready_for_submission":
        app_obj.status = payload.status

    if payload.project is not None:
        existing_project = db.scalar(select(Project).where(Project.application_id == app_obj.id))
        if existing_project:
            for k, v in payload.project.model_dump().items():
                setattr(existing_project, k, v)
        else:
            db.add(Project(application_id=app_obj.id, **payload.project.model_dump()))

    if payload.venue is not None:
        existing_venue = db.scalar(select(Venue).where(Venue.application_id == app_obj.id))
        if existing_venue:
            for k, v in payload.venue.model_dump().items():
                setattr(existing_venue, k, v)
        else:
            db.add(Venue(application_id=app_obj.id, **payload.venue.model_dump()))

    record_audit_log(
        db,
        action="application.updated",
        resource_type="application",
        resource_id=app_obj.id,
        organization_id=app_obj.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"current_step": app_obj.current_step},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(app_obj)
    return _serialize_application(db, app_obj)


@router.post("/{application_id}/analyze", response_model=AnalyzeTriggerResponse)
def analyze_application(
    application_id: uuid.UUID,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id, allowed_org_roles=ORG_EDITOR_ROLES)

    agent_run = AgentRun(
        organization_id=app_obj.organization_id,
        application_id=app_obj.id,
        grant_id=app_obj.grant_id,
        workflow_name="application_compliance_pipeline",
        status="queued",
        current_node="queued",
        input_state={
            "application_id": str(app_obj.id),
            "grant_id": str(app_obj.grant_id),
            "triggered_by": str(current_user.id),
        },
    )
    db.add(agent_run)
    db.flush()

    record_audit_log(
        db,
        action="application.analyze_triggered",
        resource_type="agent_run",
        resource_id=agent_run.id,
        organization_id=app_obj.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()

    async_res = run_compliance_pipeline_task.delay(str(agent_run.id))
    agent_run.celery_task_id = getattr(async_res, "id", None)
    db.commit()
    db.refresh(agent_run)

    return AnalyzeTriggerResponse(
        agent_run_id=agent_run.id,
        job_id=agent_run.celery_task_id,
        status=agent_run.status,
        message="LangGraph compliance analysis executed.",
    )


@router.get("/{application_id}/requirements", response_model=List[ApplicationRequirementOut])
def get_application_requirements(
    application_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    items = list(
        db.scalars(
            select(ApplicationRequirement)
            .where(ApplicationRequirement.application_id == app_obj.id)
            .order_by(ApplicationRequirement.is_mandatory_effective.desc(), ApplicationRequirement.created_at.asc())
        ).all()
    )
    return [_serialize_checklist_item(db, item) for item in items]


@router.post("/{application_id}/documents", response_model=UploadedDocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_application_document(
    application_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    application_requirement_id: Optional[uuid.UUID] = Form(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id, allowed_org_roles=ORG_EDITOR_ROLES)
    raw_bytes = await file.read()
    safe_name, sha256_hex = validate_uploaded_file(file.filename or "document.pdf", raw_bytes)

    expected_code: Optional[str] = None
    linked_req_item: Optional[ApplicationRequirement] = None
    if application_requirement_id is not None:
        linked_req_item = db.scalar(
            select(ApplicationRequirement).where(
                ApplicationRequirement.id == application_requirement_id,
                ApplicationRequirement.application_id == app_obj.id,
            )
        )
        if not linked_req_item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Linked application requirement not found.",
            )
        req_obj = db.scalar(select(Requirement).where(Requirement.id == linked_req_item.requirement_id))
        expected_code = req_obj.document_type_code if req_obj else None

    # Handle version history when replacing document for the same checklist slot
    version_num = 1
    parent_id: Optional[uuid.UUID] = None
    if linked_req_item is not None:
        prior_docs = list(
            db.scalars(
                select(UploadedDocument)
                .where(
                    UploadedDocument.application_id == app_obj.id,
                    UploadedDocument.application_requirement_id == linked_req_item.id,
                    UploadedDocument.deleted_at.is_(None),
                )
                .order_by(UploadedDocument.version.desc())
            ).all()
        )
        if prior_docs:
            latest_prior = prior_docs[0]
            version_num = latest_prior.version + 1
            parent_id = latest_prior.id
            for d in prior_docs:
                d.is_latest = False

    storage = StorageService()
    mime_type = file.content_type or "application/octet-stream"
    storage_path = storage.save_bytes(
        folder=f"applications/{app_obj.organization_id}/{app_obj.id}",
        filename=safe_name,
        content=raw_bytes,
        mime_type=mime_type,
    )

    verification = verify_uploaded_document_content(
        content=raw_bytes,
        filename=safe_name,
        expected_document_type=expected_code,
    )

    doc = UploadedDocument(
        organization_id=app_obj.organization_id,
        application_id=app_obj.id,
        application_requirement_id=linked_req_item.id if linked_req_item else None,
        uploaded_by=current_user.id,
        file_name=safe_name,
        file_path=storage_path,
        mime_type=mime_type,
        file_size_bytes=len(raw_bytes),
        checksum_sha256=sha256_hex,
        version=version_num,
        parent_document_id=parent_id,
        is_latest=True,
        status="under_review",
        predicted_category=verification["predicted_category"],
        classification_confidence=verification["classification_confidence"],
        extracted_text_preview=verification["extracted_text_preview"],
        readability_score=verification["readability_score"],
        detected_expiry_date=verification["detected_expiry_date"],
        needs_human_review=verification["needs_human_review"],
        verification_notes=verification["verification_notes"],
    )
    db.add(doc)
    db.flush()

    db.add(
        DocumentReview(
            document_id=doc.id,
            reviewer_type="ai_agent",
            decision=verification["decision"],
            comments=verification["verification_notes"],
            findings=verification["findings"],
        )
    )

    if linked_req_item is not None:
        linked_req_item.document_status = "under_review"

    sync_application_readiness_counters(db, app_obj)

    record_audit_log(
        db,
        action="document.uploaded",
        resource_type="uploaded_document",
        resource_id=doc.id,
        organization_id=app_obj.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"file_name": safe_name, "version": version_num},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(doc)

    return UploadedDocumentOut(
        **{
            c.name: getattr(doc, c.name)
            for c in UploadedDocument.__table__.columns
            if c.name in UploadedDocumentOut.model_fields
        },
        reviews=[DocumentReviewOut.model_validate(r) for r in doc.reviews],
    )


@router.get("/{application_id}/documents", response_model=List[UploadedDocumentOut])
def list_application_documents(
    application_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    docs = list(
        db.scalars(
            select(UploadedDocument)
            .where(
                UploadedDocument.application_id == app_obj.id,
                UploadedDocument.deleted_at.is_(None),
            )
            .order_by(UploadedDocument.created_at.desc())
        ).all()
    )
    return [
        UploadedDocumentOut(
            **{
                c.name: getattr(d, c.name)
                for c in UploadedDocument.__table__.columns
                if c.name in UploadedDocumentOut.model_fields
            },
            reviews=[DocumentReviewOut.model_validate(r) for r in d.reviews],
        )
        for d in docs
    ]


def _build_readiness_report(db: Session, app_obj: Application) -> ReadinessReportOut:
    org = db.scalar(select(Organization).where(Organization.id == app_obj.organization_id))
    grant = db.scalar(select(Grant).where(Grant.id == app_obj.grant_id))
    checklist_rows = list(
        db.scalars(
            select(ApplicationRequirement).where(ApplicationRequirement.application_id == app_obj.id)
        ).all()
    )
    metrics = sync_application_readiness_counters(db, app_obj)
    db.commit()

    serialized = [_serialize_checklist_item(db, item) for item in checklist_rows]
    missing_items = [
        c
        for c in serialized
        if c.applicability == "applicable"
        and c.is_mandatory_effective
        and c.document_status in ("missing", "rejected")
    ]
    unresolved_items = [c for c in serialized if c.applicability == "needs_clarification"]

    latest_run = db.scalar(
        select(AgentRun)
        .where(AgentRun.application_id == app_obj.id)
        .order_by(AgentRun.created_at.desc())
    )
    eligibility_findings = (
        (latest_run.output_state or {}).get("eligibility", {}).get("findings", [])
        if latest_run
        else []
    )
    evidences = (
        list(
            db.scalars(
                select(AgentEvidence).where(AgentEvidence.agent_run_id == latest_run.id)
            ).all()
        )
        if latest_run
        else []
    )
    citations = [
        {
            "agent_name": e.agent_name,
            "claim_type": e.claim_type,
            "finding": e.finding,
            "page_number": e.page_number,
            "section": e.section,
            "guideline_version": e.guideline_version,
            "is_verified_rule": e.is_verified_rule,
        }
        for e in evidences
    ]

    return ReadinessReportOut(
        application_id=app_obj.id,
        application_title=app_obj.title,
        organization_name=org.name if org else "Organization",
        grant_title=grant.title if grant else "Grant",
        guideline_version=app_obj.guideline_version,
        readiness_status=metrics["readiness_status"],
        eligibility_status=app_obj.eligibility_status,
        completion_percentage=metrics["completion_percentage"],
        total_applicable_mandatory=metrics["total_mandatory_count"],
        uploaded_documents_count=metrics["uploaded_documents_count"],
        missing_documents_count=metrics["missing_mandatory_count"],
        under_review_count=metrics["under_review_count"],
        approved_documents_count=metrics["approved_mandatory_count"],
        unresolved_conditions_count=metrics["unresolved_conditions_count"],
        optional_requirements_count=metrics["optional_requirements_count"],
        missing_items=missing_items,
        unresolved_items=unresolved_items,
        checklist=serialized,
        eligibility_findings=eligibility_findings,
        citations=citations,
        generated_at=datetime.now(timezone.utc),
    )


@router.get("/{application_id}/readiness", response_model=ReadinessReportOut)
def get_application_readiness(
    application_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    return _build_readiness_report(db, app_obj)


@router.get("/{application_id}/readiness/pdf")
def download_readiness_pdf(
    application_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    report = _build_readiness_report(db, app_obj)
    pdf_bytes = generate_readiness_pdf(report)
    safe_slug = "".join(c if c.isalnum() or c in "-_" else "_" for c in app_obj.title)[:50]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_slug}_readiness_report.pdf"'},
    )


@router.post("/{application_id}/review", response_model=ApplicationOut)
def review_application(
    application_id: uuid.UUID,
    payload: ApplicationReviewRequest,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    report = _build_readiness_report(db, app_obj)

    if payload.decision in ("approve_ready", "submit"):
        if (
            report.missing_documents_count > 0
            or report.under_review_count > 0
            or report.unresolved_conditions_count > 0
            or report.eligibility_status in ("ineligible", "needs_clarification")
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Cannot mark ready or submit while mandatory documents are missing/under review, "
                    "conditions are unresolved, or eligibility issues remain."
                ),
            )
        if payload.decision == "submit":
            app_obj.status = "submitted"
            app_obj.submitted_at = datetime.now(timezone.utc)
        else:
            app_obj.status = "ready_for_submission"
    else:
        app_obj.status = "needs_review"

    if app_obj.created_by:
        create_notification(
            db,
            user_id=app_obj.created_by,
            organization_id=app_obj.organization_id,
            title=f"Application review update: {app_obj.title}",
            message=f"Status updated to '{app_obj.status.replace('_', ' ')}'. {payload.notes}".strip(),
            category="success" if app_obj.status in ("ready_for_submission", "submitted") else "warning",
            link=f"/applications/{app_obj.id}/readiness",
        )

    record_audit_log(
        db,
        action=f"application.review.{payload.decision}",
        resource_type="application",
        resource_id=app_obj.id,
        organization_id=app_obj.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"notes": payload.notes},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(app_obj)
    return _serialize_application(db, app_obj)


@router.get("/{application_id}/history", response_model=List[AuditLogOut])
def get_application_history(
    application_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj = _get_accessible_application(db, current_user, application_id)
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(
                AuditLog.organization_id == app_obj.organization_id,
            )
            .order_by(AuditLog.created_at.desc())
            .limit(100)
        ).all()
    )
    return [AuditLogOut.model_validate(entry) for entry in logs]
