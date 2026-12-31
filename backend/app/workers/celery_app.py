from celery import Celery
from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "grantready_ai",
    broker=settings.redis_url,
    backend=settings.redis_url,
)

celery_app.conf.update(
    task_always_eager=settings.celery_task_always_eager,
    task_eager_propagates=True,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    task_default_retry_delay=5,
)


@celery_app.task(bind=True, max_retries=2, name="grantready.process_guideline")
def process_guideline_task(self, guideline_id: str) -> dict:
    import uuid
    from app.database.session import session_scope
    from app.services.guideline_service import process_guideline_document

    try:
        with session_scope() as db:
            guideline = process_guideline_document(db, uuid.UUID(guideline_id))
            return {
                "guideline_id": str(guideline.id),
                "processing_status": guideline.processing_status,
                "page_count": guideline.page_count,
            }
    except Exception as exc:
        if not settings.celery_task_always_eager and self.request.retries < self.max_retries:
            raise self.retry(exc=exc)
        return {"guideline_id": guideline_id, "processing_status": "failed", "error": str(exc)}


@celery_app.task(bind=True, max_retries=2, name="grantready.run_compliance_pipeline")
def run_compliance_pipeline_task(self, agent_run_id: str) -> dict:
    import uuid
    from sqlalchemy import select
    from app.agents.workflow import run_compliance_workflow
    from app.database.models import AgentRun
    from app.database.session import session_scope

    try:
        with session_scope() as db:
            run = db.scalar(select(AgentRun).where(AgentRun.id == uuid.UUID(agent_run_id)))
            if not run:
                return {"agent_run_id": agent_run_id, "status": "failed", "error": "AgentRun not found"}
            completed = run_compliance_workflow(db, run)
            return {"agent_run_id": str(completed.id), "status": completed.status}
    except Exception as exc:
        if not settings.celery_task_always_eager and self.request.retries < self.max_retries:
            raise self.retry(exc=exc)
        return {"agent_run_id": agent_run_id, "status": "failed", "error": str(exc)}
