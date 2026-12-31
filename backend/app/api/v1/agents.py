import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import REVIEWER_ROLES, get_current_user, verify_org_membership
from app.database.models import AgentEvidence, AgentRun, Profile
from app.database.session import get_db
from app.schemas.agent import AgentEvidenceOut, AgentRunOut
from app.workers.celery_app import run_compliance_pipeline_task

router = APIRouter(prefix="/agent-runs", tags=["Agent Runs"])


@router.get("/{agent_run_id}", response_model=AgentRunOut)
def get_agent_run(
    agent_run_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.scalar(select(AgentRun).where(AgentRun.id == agent_run_id))
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent run not found.")
    if run.organization_id and current_user.role not in REVIEWER_ROLES:
        verify_org_membership(db, current_user, run.organization_id)
    evidences = list(
        db.scalars(select(AgentEvidence).where(AgentEvidence.agent_run_id == run.id)).all()
    )
    return AgentRunOut(
        **{
            c.name: getattr(run, c.name)
            for c in AgentRun.__table__.columns
            if c.name in AgentRunOut.model_fields
        },
        evidences=[AgentEvidenceOut.model_validate(e) for e in evidences],
    )


@router.post("/{agent_run_id}/retry", response_model=AgentRunOut)
def retry_agent_run(
    agent_run_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.scalar(select(AgentRun).where(AgentRun.id == agent_run_id))
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent run not found.")
    if run.organization_id and current_user.role not in REVIEWER_ROLES:
        verify_org_membership(db, current_user, run.organization_id)

    run.status = "queued"
    run.error_message = None
    db.commit()

    run_compliance_pipeline_task.delay(str(run.id))
    db.refresh(run)
    evidences = list(
        db.scalars(select(AgentEvidence).where(AgentEvidence.agent_run_id == run.id)).all()
    )
    return AgentRunOut(
        **{
            c.name: getattr(run, c.name)
            for c in AgentRun.__table__.columns
            if c.name in AgentRunOut.model_fields
        },
        evidences=[AgentEvidenceOut.model_validate(e) for e in evidences],
    )
