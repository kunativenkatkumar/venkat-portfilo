from datetime import datetime
from typing import List, Optional
import uuid
from pydantic import BaseModel, EmailStr, Field

from app.schemas.common import ORMModel


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    organization_type: str = Field(min_length=2, max_length=80)
    registration_number: str = Field(min_length=2, max_length=120)
    contact_person: str = Field(min_length=2, max_length=255)
    email: EmailStr
    phone: str = Field(min_length=4, max_length=64)
    address: str = Field(min_length=4, max_length=1000)
    country: str = Field(min_length=2, max_length=120)
    website: Optional[str] = Field(default=None, max_length=500)
    annual_budget: Optional[float] = Field(default=None, ge=0)


class OrganizationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    organization_type: Optional[str] = Field(default=None, min_length=2, max_length=80)
    registration_number: Optional[str] = Field(default=None, min_length=2, max_length=120)
    contact_person: Optional[str] = Field(default=None, min_length=2, max_length=255)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, min_length=4, max_length=64)
    address: Optional[str] = Field(default=None, min_length=4, max_length=1000)
    country: Optional[str] = Field(default=None, min_length=2, max_length=120)
    website: Optional[str] = Field(default=None, max_length=500)
    annual_budget: Optional[float] = Field(default=None, ge=0)


class OrganizationMemberOut(ORMModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    role: str
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    created_at: datetime


class OrganizationMemberInvite(BaseModel):
    email: EmailStr
    role: str = Field(
        default="team_member",
        pattern="^(organization_admin|application_manager|team_member|grant_reviewer)$",
    )


class OrganizationMemberRoleUpdate(BaseModel):
    role: str = Field(
        pattern="^(organization_admin|application_manager|team_member|grant_reviewer)$"
    )


class OrganizationOut(ORMModel):
    id: uuid.UUID
    name: str
    organization_type: str
    registration_number: str
    contact_person: str
    email: str
    phone: str
    address: str
    country: str
    website: Optional[str] = None
    annual_budget: Optional[float] = None
    created_by: Optional[uuid.UUID] = None
    created_at: datetime
    updated_at: datetime
    members: List[OrganizationMemberOut] = []
