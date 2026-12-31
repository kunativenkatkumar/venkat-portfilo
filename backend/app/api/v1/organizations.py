from datetime import datetime, timezone
from typing import List
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import create_notification, record_audit_log
from app.core.security import (
    ORG_ADMIN_ROLES,
    get_client_ip,
    get_current_user,
    verify_org_membership,
)
from app.database.models import Organization, OrganizationMember, Profile
from app.database.session import get_db
from app.schemas.common import MessageResponse
from app.schemas.organization import (
    OrganizationCreate,
    OrganizationMemberInvite,
    OrganizationMemberOut,
    OrganizationMemberRoleUpdate,
    OrganizationOut,
    OrganizationUpdate,
)

router = APIRouter(prefix="/organizations", tags=["Organizations"])


def _serialize_org(db: Session, org: Organization) -> OrganizationOut:
    members_rows = list(
        db.scalars(
            select(OrganizationMember).where(
                OrganizationMember.organization_id == org.id,
                OrganizationMember.deleted_at.is_(None),
            )
        ).all()
    )
    members_out: List[OrganizationMemberOut] = []
    for m in members_rows:
        user_obj = db.scalar(select(Profile).where(Profile.id == m.user_id))
        members_out.append(
            OrganizationMemberOut(
                id=m.id,
                organization_id=m.organization_id,
                user_id=m.user_id,
                role=m.role,
                user_email=user_obj.email if user_obj else None,
                user_name=user_obj.full_name if user_obj else None,
                created_at=m.created_at,
            )
        )
    return OrganizationOut(
        id=org.id,
        name=org.name,
        organization_type=org.organization_type,
        registration_number=org.registration_number,
        contact_person=org.contact_person,
        email=org.email,
        phone=org.phone,
        address=org.address,
        country=org.country,
        website=org.website,
        annual_budget=org.annual_budget,
        created_by=org.created_by,
        created_at=org.created_at,
        updated_at=org.updated_at,
        members=members_out,
    )


@router.post("", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org = Organization(
        name=payload.name.strip(),
        organization_type=payload.organization_type.strip(),
        registration_number=payload.registration_number.strip(),
        contact_person=payload.contact_person.strip(),
        email=payload.email.lower().strip(),
        phone=payload.phone.strip(),
        address=payload.address.strip(),
        country=payload.country.strip(),
        website=payload.website,
        annual_budget=payload.annual_budget,
        created_by=current_user.id,
    )
    db.add(org)
    db.flush()

    db.add(
        OrganizationMember(
            organization_id=org.id,
            user_id=current_user.id,
            role="organization_admin",
            invited_by=current_user.id,
        )
    )
    record_audit_log(
        db,
        action="organization.created",
        resource_type="organization",
        resource_id=org.id,
        organization_id=org.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"name": org.name},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(org)
    return _serialize_org(db, org)


@router.get("", response_model=List[OrganizationOut])
def list_organizations(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "super_admin":
        orgs = list(
            db.scalars(
                select(Organization).where(Organization.deleted_at.is_(None)).order_by(Organization.created_at.desc())
            ).all()
        )
    else:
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
        orgs = list(
            db.scalars(
                select(Organization)
                .where(Organization.id.in_(org_ids), Organization.deleted_at.is_(None))
                .order_by(Organization.created_at.desc())
            ).all()
        )
    return [_serialize_org(db, o) for o in orgs]


@router.get("/{organization_id}", response_model=OrganizationOut)
def get_organization(
    organization_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_org_membership(db, current_user, organization_id)
    org = db.scalar(
        select(Organization).where(Organization.id == organization_id, Organization.deleted_at.is_(None))
    )
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")
    return _serialize_org(db, org)


@router.put("/{organization_id}", response_model=OrganizationOut)
def update_organization(
    organization_id: uuid.UUID,
    payload: OrganizationUpdate,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_org_membership(db, current_user, organization_id, allowed_org_roles=ORG_ADMIN_ROLES)
    org = db.scalar(
        select(Organization).where(Organization.id == organization_id, Organization.deleted_at.is_(None))
    )
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")

    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(org, field, val)

    record_audit_log(
        db,
        action="organization.updated",
        resource_type="organization",
        resource_id=org.id,
        organization_id=org.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(org)
    return _serialize_org(db, org)


@router.post("/{organization_id}/members", response_model=OrganizationMemberOut, status_code=status.HTTP_201_CREATED)
def invite_member(
    organization_id: uuid.UUID,
    payload: OrganizationMemberInvite,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_org_membership(db, current_user, organization_id, allowed_org_roles=ORG_ADMIN_ROLES)
    org = db.scalar(select(Organization).where(Organization.id == organization_id, Organization.deleted_at.is_(None)))
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found.")

    target_user = db.scalar(select(Profile).where(Profile.email == payload.email.lower().strip()))
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered user found with that email address. Ask them to register first.",
        )

    existing = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.user_id == target_user.id,
        )
    )
    if existing and existing.deleted_at is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already a member of this organization.")

    if existing:
        existing.deleted_at = None
        existing.role = payload.role
        member = existing
    else:
        member = OrganizationMember(
            organization_id=organization_id,
            user_id=target_user.id,
            role=payload.role,
            invited_by=current_user.id,
        )
        db.add(member)

    create_notification(
        db,
        user_id=target_user.id,
        organization_id=organization_id,
        title=f"Added to {org.name}",
        message=f"You have been added as {payload.role.replace('_', ' ')} for {org.name}.",
        category="info",
        link="/team",
    )
    db.commit()
    db.refresh(member)
    return OrganizationMemberOut(
        id=member.id,
        organization_id=member.organization_id,
        user_id=member.user_id,
        role=member.role,
        user_email=target_user.email,
        user_name=target_user.full_name,
        created_at=member.created_at,
    )


@router.put("/{organization_id}/members/{member_id}", response_model=OrganizationMemberOut)
def update_member_role(
    organization_id: uuid.UUID,
    member_id: uuid.UUID,
    payload: OrganizationMemberRoleUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_org_membership(db, current_user, organization_id, allowed_org_roles=ORG_ADMIN_ROLES)
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.deleted_at.is_(None),
        )
    )
    if not member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found.")
    member.role = payload.role
    db.commit()
    db.refresh(member)
    user_obj = db.scalar(select(Profile).where(Profile.id == member.user_id))
    return OrganizationMemberOut(
        id=member.id,
        organization_id=member.organization_id,
        user_id=member.user_id,
        role=member.role,
        user_email=user_obj.email if user_obj else None,
        user_name=user_obj.full_name if user_obj else None,
        created_at=member.created_at,
    )


@router.delete("/{organization_id}/members/{member_id}", response_model=MessageResponse)
def remove_member(
    organization_id: uuid.UUID,
    member_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_org_membership(db, current_user, organization_id, allowed_org_roles=ORG_ADMIN_ROLES)
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.id == member_id,
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.deleted_at.is_(None),
        )
    )
    if not member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found.")
    if member.user_id == current_user.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot remove yourself.")
    member.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return MessageResponse(message="Team member removed.")
