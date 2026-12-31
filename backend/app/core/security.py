from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
import secrets
from typing import Iterable, Optional
import uuid
import bcrypt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from jwt import PyJWKClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.database.models import OrganizationMember, Profile
from app.database.session import get_db

logger = get_logger(__name__)
bearer_scheme = HTTPBearer(auto_error=False)

PLATFORM_ROLES = {
    "super_admin",
    "organization_admin",
    "application_manager",
    "team_member",
    "grant_reviewer",
}

ORG_ADMIN_ROLES = {"organization_admin"}
ORG_EDITOR_ROLES = {"organization_admin", "application_manager", "team_member"}
REVIEWER_ROLES = {"super_admin", "grant_reviewer"}

ALLOWED_DOC_EXTENSIONS = {".pdf", ".docx", ".doc", ".jpg", ".jpeg", ".png"}
ALLOWED_GUIDELINE_EXTENSIONS = {".pdf", ".docx"}

MAGIC_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    ".pdf": (b"%PDF-",),
    ".docx": (b"PK\x03\x04", b"PK\x05\x06"),
    ".doc": (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1",),
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".png": (b"\x89PNG\r\n\x1a\n",),
}

INJECTION_PATTERNS = [
    re.compile(r"(?i)ignore\s+(all\s+)?previous\s+instructions"),
    re.compile(r"(?i)disregard\s+(all\s+)?(system|developer)\s+instructions"),
    re.compile(r"(?i)you\s+are\s+now\s+(a|an|in)\s+"),
    re.compile(r"(?i)override\s+(admin|authoritative|compliance)\s+rules"),
    re.compile(r"<\|.*?\|>"),
]


def hash_password(password: str) -> str:
    pw_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(pw_bytes, salt).decode("utf-8")


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(
    user_id: uuid.UUID,
    email: str,
    role: str,
    expires_minutes: int = 60 * 24,
) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "role": "authenticated",
        "app_role": role,
        "aud": "authenticated",
        "iss": "grantready-local-auth",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.supabase_jwt_secret, algorithm="HS256")


_jwks_client_cache: dict[str, PyJWKClient] = {}


def decode_jwt_token(token: str) -> dict:
    settings = get_settings()
    try:
        unverified_header = jwt.get_unverified_header(token)
        alg = unverified_header.get("alg", "HS256")
        if alg in ("RS256", "ES256") and settings.is_supabase_auth_configured:
            jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
            if jwks_url not in _jwks_client_cache:
                _jwks_client_cache[jwks_url] = PyJWKClient(jwks_url)
            signing_key = _jwks_client_cache[jwks_url].get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
            )
        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        ) from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Profile:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    claims = decode_jwt_token(credentials.credentials)
    sub = claims.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject claim.",
        )
    try:
        user_uuid = uuid.UUID(str(sub))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed user identifier in token.",
        ) from exc

    user = db.scalar(
        select(Profile).where(Profile.id == user_uuid, Profile.deleted_at.is_(None))
    )
    if not user and claims.get("email"):
        # Auto-provision local profile record for first-time Supabase Auth sign-in
        meta = claims.get("user_metadata") or {}
        app_meta = claims.get("app_metadata") or {}
        role = app_meta.get("app_role") or claims.get("app_role") or "team_member"
        if role not in PLATFORM_ROLES:
            role = "team_member"
        user = Profile(
            id=user_uuid,
            email=str(claims["email"]).lower(),
            full_name=meta.get("full_name") or str(claims["email"]).split("@")[0],
            role=role,
            email_verified=bool(claims.get("email_confirmed_at") or True),
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found or inactive.",
        )
    return user


def require_roles(*allowed_roles: str):
    def _dependency(current_user: Profile = Depends(get_current_user)) -> Profile:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {', '.join(allowed_roles)}.",
            )
        return current_user

    return _dependency


def verify_org_membership(
    db: Session,
    user: Profile,
    organization_id: uuid.UUID,
    allowed_org_roles: Optional[Iterable[str]] = None,
) -> Optional[OrganizationMember]:
    if user.role == "super_admin":
        return None
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.user_id == user.id,
            OrganizationMember.deleted_at.is_(None),
        )
    )
    if not member:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you are not a member of this organization.",
        )
    if allowed_org_roles is not None and member.role not in set(allowed_org_roles):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: insufficient organization role.",
        )
    return member


def sanitize_filename(filename: str) -> str:
    base = filename.replace("\\", "/").split("/")[-1].strip()
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    return cleaned[:180] or f"upload_{secrets.token_hex(4)}"


def validate_uploaded_file(
    filename: str,
    content: bytes,
    allowed_extensions: set[str] | None = None,
) -> tuple[str, str]:
    settings = get_settings()
    allowed = allowed_extensions or ALLOWED_DOC_EXTENSIONS
    safe_name = sanitize_filename(filename)
    ext = "." + safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""
    if ext not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed types: {', '.join(sorted(allowed))}.",
        )
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
        )
    expected_sigs = MAGIC_SIGNATURES.get(ext, ())
    if expected_sigs and not any(content.startswith(sig) for sig in expected_sigs):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File content signature does not match declared extension '{ext}'.",
        )
    sha256_hex = hashlib.sha256(content).hexdigest()
    return safe_name, sha256_hex


def sanitize_untrusted_text(text: str, max_chars: int = 12000) -> str:
    clipped = (text or "")[:max_chars]
    for pattern in INJECTION_PATTERNS:
        clipped = pattern.sub("[REDACTED_INSTRUCTION_LIKE_TEXT]", clipped)
    return clipped.strip()


def wrap_untrusted_evidence(label: str, text: str) -> str:
    safe = sanitize_untrusted_text(text)
    return f"<untrusted_document label=\"{label}\">\n{safe}\n</untrusted_document>"


def generate_signed_download_token(storage_path: str, expires_in: int = 300) -> tuple[str, int]:
    settings = get_settings()
    exp = int(datetime.now(timezone.utc).timestamp()) + expires_in
    msg = f"{storage_path}:{exp}".encode("utf-8")
    sig = hmac.new(settings.supabase_jwt_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return sig, exp


def verify_signed_download_token(storage_path: str, sig: str, exp: int) -> bool:
    settings = get_settings()
    now_ts = int(datetime.now(timezone.utc).timestamp())
    if now_ts > exp:
        return False
    msg = f"{storage_path}:{exp}".encode("utf-8")
    expected = hmac.new(settings.supabase_jwt_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig)


def get_client_ip(request: Optional[Request]) -> str | None:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None
