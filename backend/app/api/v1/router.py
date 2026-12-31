from datetime import datetime, timezone
from fastapi import APIRouter

from app.api.v1 import (
    admin,
    agents,
    applications,
    assistant,
    auth,
    documents,
    grants,
    notifications,
    organizations,
)
from app.core.config import get_settings
from app.schemas.common import HealthResponse
from app.services.extraction import is_tesseract_available

api_router = APIRouter()


@api_router.get("/health", response_model=HealthResponse, tags=["System"])
def health_check():
    settings = get_settings()
    return HealthResponse(
        status="ok",
        environment=settings.environment,
        database_dialect="sqlite" if settings.is_sqlite else "postgresql",
        openai_configured=settings.is_openai_configured,
        supabase_configured=settings.is_supabase_auth_configured,
        tesseract_available=is_tesseract_available(),
        celery_eager_mode=settings.celery_task_always_eager,
        timestamp=datetime.now(timezone.utc),
    )


api_router.include_router(auth.router)
api_router.include_router(organizations.router)
api_router.include_router(grants.router)
api_router.include_router(applications.router)
api_router.include_router(documents.router)
api_router.include_router(assistant.router)
api_router.include_router(agents.router)
api_router.include_router(notifications.router)
api_router.include_router(admin.router)
