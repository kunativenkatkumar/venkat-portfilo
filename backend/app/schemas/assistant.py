from typing import List, Optional
import uuid
from pydantic import BaseModel, Field

from app.schemas.common import CitationRef


class ChatMessageItem(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=6000)


class AssistantChatRequest(BaseModel):
    grant_id: Optional[uuid.UUID] = None
    application_id: Optional[uuid.UUID] = None
    message: str = Field(min_length=1, max_length=4000)
    history: List[ChatMessageItem] = Field(default_factory=list)
    stream: bool = False


class AssistantChatResponse(BaseModel):
    answer: str
    used_llm: bool
    evidence_status: str
    citations: List[CitationRef] = Field(default_factory=list)
    suggested_questions: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
