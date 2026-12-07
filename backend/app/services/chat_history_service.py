"""Chat history: every question and answer of the health helper is saved under the user's account.

Only the owner can list, open or delete their conversations. Nothing is ever deleted automatically.
"""
import json
import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import User
from app.models.chat import ChatConversation, ChatMessageRecord
from app.models.mixins import utcnow

TITLE_LENGTH = 80


def _title(question: str) -> str:
    text = " ".join(question.split())
    return text if len(text) <= TITLE_LENGTH else text[: TITLE_LENGTH - 1].rstrip() + "…"


def get_owned(db: Session, user: User, conversation_id: uuid.UUID) -> ChatConversation:
    convo = db.get(ChatConversation, conversation_id)
    if convo is None or convo.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    return convo


def save_exchange(db: Session, user: User, conversation_id: uuid.UUID | None, mode: str, question: str,
                  question_language: str | None, reply: str, reply_language: str, is_emergency: bool,
                  suggestions: list[str], related: list[dict]) -> ChatConversation:
    """Append one question + answer, creating the conversation on its first message."""
    if conversation_id is not None:
        convo = get_owned(db, user, conversation_id)
    else:
        convo = ChatConversation(user_id=user.id, mode=mode, title=_title(question))
        db.add(convo)
        db.flush()
    position = db.scalar(select(func.coalesce(func.max(ChatMessageRecord.position), -1))
                         .where(ChatMessageRecord.conversation_id == convo.id)) + 1
    db.add_all([
        ChatMessageRecord(conversation_id=convo.id, position=position, role="user", content=question,
                          language_code=question_language, is_emergency=False, extras_json="{}"),
        ChatMessageRecord(conversation_id=convo.id, position=position + 1, role="assistant", content=reply,
                          language_code=reply_language, is_emergency=is_emergency,
                          extras_json=json.dumps({"suggestions": suggestions, "related": related}, ensure_ascii=False)),
    ])
    convo.updated_at = utcnow()
    db.commit()
    return convo


def list_conversations(db: Session, user: User, mode: str | None, limit: int, offset: int) -> list[dict]:
    counts = (select(ChatMessageRecord.conversation_id, func.count().label("n"))
              .group_by(ChatMessageRecord.conversation_id).subquery())
    query = (select(ChatConversation, func.coalesce(counts.c.n, 0))
             .outerjoin(counts, counts.c.conversation_id == ChatConversation.id)
             .where(ChatConversation.user_id == user.id))
    if mode:
        query = query.where(ChatConversation.mode == mode)
    rows = db.execute(query.order_by(ChatConversation.updated_at.desc()).limit(limit).offset(offset)).all()
    return [{"id": c.id, "title": c.title, "mode": c.mode, "created_at": c.created_at, "updated_at": c.updated_at,
             "message_count": n} for c, n in rows]


def message_out(m: ChatMessageRecord) -> dict:
    extras = json.loads(m.extras_json or "{}")
    return {"id": m.id, "role": m.role, "content": m.content, "language": m.language_code,
            "is_emergency": m.is_emergency, "suggestions": extras.get("suggestions", []),
            "related_content": extras.get("related", []), "created_at": m.created_at}


def delete_conversation(db: Session, user: User, conversation_id: uuid.UUID) -> None:
    db.delete(get_owned(db, user, conversation_id))
    db.commit()
