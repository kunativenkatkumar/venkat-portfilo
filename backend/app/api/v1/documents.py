from datetime import datetime, timezone
from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.applications import sync_application_readiness_counters
from app.core.audit import create_notification, record_audit_log
from app.core.security import (
    ORG_ADMIN_ROLES,
    ORG_EDITOR_ROLES,
    REVIEWER_ROLES,
    get_client_ip,
    get_current_user,
    verify_org_membership,
    verify_signed_download_token,
)
from app.database.models import (
    Application,
    ApplicationRequirement,
    DocumentReview,
    OrganizationMember,
    Profile,
    Requirement,
    UploadedDocument,
)
from app.database.session import get_db
from app.schemas.common import MessageResponse
from app.schemas.document import (
    DocumentReviewCreate,
    DocumentReviewOut,
    SignedDownloadOut,
    UploadedDocumentOut,
)
from app.services.document_verifier import verify_uploaded_document_content
from app.services.storage import StorageService

router = APIRouter(prefix="/documents", tags=["Documents"])


def _get_accessible_document(
    db: Session,
    user: Profile,
    document_id: uuid.UUID,
    allowed_org_roles: Optional[set[str]] = None,
) -> UploadedDocument:
    doc = db.scalar(
        select(UploadedDocument).where(
            UploadedDocument.id == document_id,
            UploadedDocument.deleted_at.is_(None),
        )
    )
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    if user.role not in REVIEWER_ROLES:
        verify_org_membership(db, user, doc.organization_id, allowed_org_roles=allowed_org_roles)
    return doc


def _serialize_doc(doc: UploadedDocument) -> UploadedDocumentOut:
    return UploadedDocumentOut(
        **{
            c.name: getattr(doc, c.name)
            for c in UploadedDocument.__table__.columns
            if c.name in UploadedDocumentOut.model_fields
        },
        reviews=[DocumentReviewOut.model_validate(r) for r in doc.reviews],
    )


@router.get("", response_model=List[UploadedDocumentOut])
def list_documents(
    application_id: Optional[uuid.UUID] = Query(default=None),
    include_history: bool = Query(default=False),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(UploadedDocument).where(UploadedDocument.deleted_at.is_(None))
    if not include_history:
        stmt = stmt.where(UploadedDocument.is_latest.is_(True))
    if application_id:
        stmt = stmt.where(UploadedDocument.application_id == application_id)

    if current_user.role not in REVIEWER_ROLES:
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
        stmt = stmt.where(UploadedDocument.organization_id.in_(org_ids))

    docs = list(db.scalars(stmt.order_by(UploadedDocument.created_at.desc())).all())
    return [_serialize_doc(d) for d in docs]


@router.get("/download")
def download_signed_local_document(
    path: str = Query(...),
    sig: str = Query(...),
    exp: int = Query(...),
):
    if not verify_signed_download_token(path, sig, exp):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Signed download URL is invalid or has expired.",
        )
    storage = StorageService()
    try:
        content = storage.read_bytes(path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file not found.") from exc
    filename = path.split("/")[-1]
    return Response(
        content=content,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{document_id}/download-url", response_model=SignedDownloadOut)
def get_signed_download_url(
    document_id: uuid.UUID,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(db, current_user, document_id)
    storage = StorageService()
    base_url = str(request.base_url).rstrip("/")
    signed_url = storage.create_signed_download_url(
        doc.file_path,
        expires_in=300,
        api_base_url=base_url,
    )
    return SignedDownloadOut(download_url=signed_url, expires_in_seconds=300)


@router.post("/{document_id}/verify", response_model=UploadedDocumentOut)
def verify_document(
    document_id: uuid.UUID,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(db, current_user, document_id, allowed_org_roles=ORG_EDITOR_ROLES)
    storage = StorageService()
    raw_bytes = storage.read_bytes(doc.file_path)

    expected_code = None
    linked_item = None
    if doc.application_requirement_id:
        linked_item = db.scalar(
            select(ApplicationRequirement).where(
                ApplicationRequirement.id == doc.application_requirement_id
            )
        )
        if linked_item:
            req_obj = db.scalar(select(Requirement).where(Requirement.id == linked_item.requirement_id))
            expected_code = req_obj.document_type_code if req_obj else None

    verification = verify_uploaded_document_content(
        content=raw_bytes,
        filename=doc.file_name,
        expected_document_type=expected_code,
    )
    doc.predicted_category = verification["predicted_category"]
    doc.classification_confidence = verification["classification_confidence"]
    doc.extracted_text_preview = verification["extracted_text_preview"]
    doc.readability_score = verification["readability_score"]
    doc.detected_expiry_date = verification["detected_expiry_date"]
    doc.needs_human_review = verification["needs_human_review"]
    doc.verification_notes = verification["verification_notes"]
    if doc.status == "uploaded":
        doc.status = "under_review"

    db.add(
        DocumentReview(
            document_id=doc.id,
            reviewer_type="ai_agent",
            decision=verification["decision"],
            comments=verification["verification_notes"],
            findings=verification["findings"],
        )
    )
    if linked_item and doc.status != "approved":
        linked_item.document_status = "under_review"

    app_obj = db.scalar(select(Application).where(Application.id == doc.application_id))
    if app_obj:
        sync_application_readiness_counters(db, app_obj)

    record_audit_log(
        db,
        action="document.verified",
        resource_type="uploaded_document",
        resource_id=doc.id,
        organization_id=doc.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"predicted_category": doc.predicted_category},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.post("/{document_id}/review", response_model=UploadedDocumentOut)
def review_document(
    document_id: uuid.UUID,
    payload: DocumentReviewCreate,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(
        db,
        current_user,
        document_id,
        allowed_org_roles=ORG_ADMIN_ROLES | {"grant_reviewer"},
    )
    status_map = {
        "approved": "approved",
        "rejected": "rejected",
        "needs_review": "under_review",
    }
    doc.status = status_map[payload.decision]
    doc.needs_human_review = payload.decision == "needs_review"

    db.add(
        DocumentReview(
            document_id=doc.id,
            reviewer_id=current_user.id,
            reviewer_type="human",
            decision=payload.decision,
            comments=payload.comments,
            findings={"reviewed_by": current_user.email},
        )
    )

    if doc.application_requirement_id:
        linked_item = db.scalar(
            select(ApplicationRequirement).where(
                ApplicationRequirement.id == doc.application_requirement_id
            )
        )
        if linked_item:
            linked_item.document_status = doc.status

    app_obj = db.scalar(select(Application).where(Application.id == doc.application_id))
    if app_obj:
        sync_application_readiness_counters(db, app_obj)

    if doc.uploaded_by:
        create_notification(
            db,
            user_id=doc.uploaded_by,
            organization_id=doc.organization_id,
            title=f"Document {payload.decision}: {doc.file_name}",
            message=payload.comments or f"Document status updated to {doc.status}.",
            category="success" if payload.decision == "approved" else "warning",
            link=f"/applications/{doc.application_id}",
        )

    record_audit_log(
        db,
        action=f"document.review.{payload.decision}",
        resource_type="uploaded_document",
        resource_id=doc.id,
        organization_id=doc.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"comments": payload.comments},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.delete("/{document_id}", response_model=MessageResponse)
def delete_document(
    document_id: uuid.UUID,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(db, current_user, document_id, allowed_org_roles=ORG_EDITOR_ROLES)
    doc.deleted_at = datetime.now(timezone.utc)
    doc.is_latest = False

    if doc.application_requirement_id:
        remaining = db.scalar(
            select(UploadedDocument)
            .where(
                UploadedDocument.application_requirement_id == doc.application_requirement_id,
                UploadedDocument.deleted_at.is_(None),
                UploadedDocument.id != doc.id,
            )
            .order_by(UploadedDocument.version.desc())
        )
        linked_item = db.scalar(
            select(ApplicationRequirement).where(
                ApplicationRequirement.id == doc.application_requirement_id
            )
        )
        if linked_item:
            if remaining:
                remaining.is_latest = True
                linked_item.document_status = remaining.status
            else:
                linked_item.document_status = "missing"

    app_obj = db.scalar(select(Application).where(Application.id == doc.application_id))
    if app_obj:
        sync_application_readiness_counters(db, app_obj)

    record_audit_log(
        db,
        action="document.deleted",
        resource_type="uploaded_document",
        resource_id=doc.id,
        organization_id=doc.organization_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return MessageResponse(message="Document deleted.")
