from datetime import datetime, timedelta, timezone
import secrets
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_log
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    get_client_ip,
    get_current_user,
    hash_password,
    verify_password,
)
from app.database.models import Profile
from app.database.session import get_db
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileOut,
    ProfileUpdate,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    email_norm = payload.email.lower().strip()
    existing = db.scalar(select(Profile).where(Profile.email == email_norm))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = Profile(
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="organization_admin",
        email_verified=True if get_settings().environment != "production" else False,
        is_active=True,
        phone=payload.phone,
        job_title=payload.job_title,
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        action="user.registered",
        resource_type="profile",
        resource_id=user.id,
        actor_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    return AuthTokenResponse(
        access_token=token,
        auth_provider="supabase" if get_settings().is_supabase_auth_configured else "local_jwt",
        user=ProfileOut.model_validate(user),
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email_norm = payload.email.lower().strip()
    user = db.scalar(
        select(Profile).where(Profile.email == email_norm, Profile.deleted_at.is_(None))
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This user account is suspended.",
        )

    record_audit_log(
        db,
        action="user.login",
        resource_type="profile",
        resource_id=user.id,
        actor_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
    )
    db.commit()

    token = create_access_token(user.id, user.email, user.role)
    return AuthTokenResponse(
        access_token=token,
        auth_provider="local_jwt",
        user=ProfileOut.model_validate(user),
    )


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email_norm = payload.email.lower().strip()
    user = db.scalar(select(Profile).where(Profile.email == email_norm, Profile.deleted_at.is_(None)))
    token = None
    if user:
        token = secrets.token_urlsafe(24)
        user.reset_token = token
        user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(hours=1)
        db.commit()
    detail = (
        f"Development reset token: {token}"
        if token and get_settings().environment != "production"
        else None
    )
    return MessageResponse(
        message="If an account matches this email, password reset instructions have been issued.",
        detail=detail,
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(Profile).where(Profile.reset_token == payload.token))
    if not user or not user.reset_token_expires_at:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token.")
    exp = user.reset_token_expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token has expired.")

    user.password_hash = hash_password(payload.new_password)
    user.reset_token = None
    user.reset_token_expires_at = None
    db.commit()
    return MessageResponse(message="Password updated successfully.")


@router.post("/verify-email", response_model=ProfileOut)
def verify_email(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    current_user.email_verified = True
    db.commit()
    db.refresh(current_user)
    return ProfileOut.model_validate(current_user)


@router.get("/me", response_model=ProfileOut)
def get_me(current_user: Profile = Depends(get_current_user)):
    return ProfileOut.model_validate(current_user)


@router.put("/me", response_model=ProfileOut)
def update_me(
    payload: ProfileUpdate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone
    if payload.job_title is not None:
        current_user.job_title = payload.job_title
    db.commit()
    db.refresh(current_user)
    return ProfileOut.model_validate(current_user)
