import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import REVIEWER_ROLES, get_current_user, verify_org_membership
from app.database.models import Application, Profile
from app.database.session import get_db
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.services.assistant_service import answer_assistant_query

router = APIRouter(prefix="/assistant", tags=["AI Assistant"])


@router.post("/chat", response_model=AssistantChatResponse)
def chat_with_assistant(
    payload: AssistantChatRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_obj: Optional[Application] = None
    if payload.application_id is not None:
        app_obj = db.scalar(
            select(Application).where(
                Application.id == payload.application_id,
                Application.deleted_at.is_(None),
            )
        )
        if not app_obj:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
        if current_user.role not in REVIEWER_ROLES:
            verify_org_membership(db, current_user, app_obj.organization_id)

    response_obj = answer_assistant_query(
        db,
        grant_id=payload.grant_id,
        application=app_obj,
        message=payload.message,
        history=payload.history,
    )

    if payload.stream:
        def event_stream():
            words = response_obj.answer.split(" ")
            chunk_size = 8
            for i in range(0, len(words), chunk_size):
                piece = " ".join(words[i : i + chunk_size])
                if i + chunk_size < len(words):
                    piece += " "
                yield f"data: {json.dumps({'type': 'delta', 'content': piece})}\n\n"
            yield f"data: {json.dumps({'type': 'final', 'payload': response_obj.model_dump(mode='json')})}\n\n"

        return StreamingResponse(event_stream(), media_type="text/event-stream")

    return response_obj
