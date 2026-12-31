from datetime import datetime
from typing import Optional
import uuid
from pydantic import BaseModel, EmailStr, Field

from app.schemas.common import ORMModel


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=50)
    job_title: Optional[str] = Field(default=None, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=8)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileOut(ORMModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: str
    email_verified: bool
    is_active: bool
    phone: Optional[str] = None
    job_title: Optional[str] = None
    avatar_url: Optional[str] = None
    created_at: datetime


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    phone: Optional[str] = Field(default=None, max_length=50)
    job_title: Optional[str] = Field(default=None, max_length=120)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    auth_provider: str = "local_jwt"
    user: ProfileOut


class AdminUserRoleUpdate(BaseModel):
    role: str = Field(pattern="^(super_admin|organization_admin|application_manager|team_member|grant_reviewer)$")
    is_active: Optional[bool] = None
