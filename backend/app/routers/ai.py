"""Milestone 2 AI endpoints: translation, simplification, entity extraction and symptom guidance."""
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas.ai import (
    AIStatus,
    ChatRequest,
    ChatResponse,
    ConversationOut,
    ConversationSummary,
    ExtractionResult,
    ExtractRequest,
    RelatedContent,
    SimplificationResult,
    SimplifyRequest,
    SpeakRequest,
    SymptomRequest,
    TranscriptionOut,
    SymptomResponse,
    TranslateRequest,
    TranslationResult,
)
from app.services import ai_service, chat_history_service, knowledge_service, voice_service
from app.services.audit_service import log_event
from app.utils.validators import validate_language

router = APIRouter(prefix="/ai", tags=["AI Language Engine"])

DISCLAIMER = ("This is general health information, not a diagnosis or treatment plan. Please consult a doctor or "
              "health worker. In an emergency call 108 or go to the nearest hospital.")


def _guard(db: Session, user: User) -> None:
    ai_service.enforce_daily_limit(db, user)


@router.get("/status", response_model=AIStatus)
def ai_status(_: User = Depends(get_current_user)):
    return AIStatus(enabled=ai_service.ai_enabled(), model=settings.AI_MODEL, daily_limit=settings.AI_DAILY_LIMIT_PER_USER,
                    **voice_service.status_info())


@router.post("/translate", response_model=TranslationResult)
def translate(data: TranslateRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Translate a prescription, discharge summary or instructions into an Indian language, with a simple version."""
    _guard(db, user)
    result = ai_service.translate_text(data.text, data.target_language, data.text_type)
    log_event(db, action="AI_TRANSLATE", resource_type="AI", actor=user, request=request,
              details=f"{data.text_type.value}->{data.target_language}")
    return result


@router.post("/simplify", response_model=SimplificationResult)
def simplify(data: SimplifyRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Rewrite medical text in simple words with practical guidance and a glossary."""
    _guard(db, user)
    result = ai_service.simplify_text(data.text, data.language)
    log_event(db, action="AI_SIMPLIFY", resource_type="AI", actor=user, request=request, details=data.language)
    return result


@router.post("/extract", response_model=ExtractionResult)
def extract(data: ExtractRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Find diseases, medicines, tests and treatment instructions in medical text."""
    _guard(db, user)
    result = ai_service.extract_entities(data.text, data.language)
    log_event(db, action="AI_EXTRACT", resource_type="AI", actor=user, request=request, details=data.language)
    return result


@router.post("/symptoms", response_model=SymptomResponse)
def symptoms(data: SymptomRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Symptom awareness: urgency, possible causes, self-care, prevention, plus related knowledge-base articles."""
    _guard(db, user)
    related = knowledge_service.find_related(db, data.symptoms, data.language)
    guidance = ai_service.symptom_guidance(
        data.symptoms, data.language, data.age, data.gender, data.duration,
        knowledge=[(item.title, item.body) for item in related],
    )
    log_event(db, action="AI_SYMPTOMS", resource_type="AI", actor=user, request=request,
              details=f"{data.language} urgency={guidance.urgency}")
    return SymptomResponse(
        **guidance.model_dump(),
        related_content=[RelatedContent(id=i.id, title=i.title, content_type=i.content_type, language_code=i.language_code)
                         for i in related],
        disclaimer=DISCLAIMER,
    )


@router.post("/chat", response_model=ChatResponse)
def chat(data: ChatRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Health helper chatbot. Send the recent conversation; the reply is in the requested language.

    Every question and answer is saved in the user's chat history: pass `conversation_id` to continue a saved
    conversation, or leave it empty to start a new one (the response returns its id)."""
    if data.conversation_id is not None:
        chat_history_service.get_owned(db, user, data.conversation_id)  # 404 before spending an AI call
    _guard(db, user)
    question = data.messages[-1].content
    related = knowledge_service.find_related(db, question, data.language, limit=3)
    result = ai_service.chat_reply(
        [(m.role, m.content) for m in data.messages[-12:]], data.language,
        knowledge=[(item.title, item.body) for item in related], voice=data.mode == "voice",
        auto_language=data.auto_language,
    )
    related_out = [RelatedContent(id=i.id, title=i.title, content_type=i.content_type, language_code=i.language_code)
                   for i in related]
    convo = chat_history_service.save_exchange(
        db, user, data.conversation_id, data.mode, question,
        data.question_language or ai_service.detect_script_language(question), result.reply, result.reply_language,
        result.is_emergency, result.suggestions, [r.model_dump(mode="json") for r in related_out],
    )
    log_event(db, action="AI_CHAT", resource_type="AI", actor=user, request=request,
              details=f"{data.language} mode={data.mode} auto={data.auto_language} emergency={result.is_emergency}")
    return ChatResponse(**result.model_dump(), related_content=related_out, conversation_id=convo.id)


# ----------------------------------------------------------------------------- chat history
@router.get("/conversations", response_model=list[ConversationSummary])
def list_conversations(mode: Optional[Literal["text", "voice"]] = None, limit: int = Query(30, ge=1, le=100),
                       offset: int = Query(0, ge=0), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Your saved conversations, newest first. Filter with mode=voice (Ask by voice) or mode=text (chatbot)."""
    return chat_history_service.list_conversations(db, user, mode, limit, offset)


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """One saved conversation with all its messages."""
    convo = chat_history_service.get_owned(db, user, conversation_id)
    messages = [chat_history_service.message_out(m) for m in convo.messages]
    return ConversationOut(id=convo.id, title=convo.title, mode=convo.mode, created_at=convo.created_at,
                           updated_at=convo.updated_at, message_count=len(messages), messages=messages)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conversation_id: uuid.UUID, request: Request, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    """Delete one of your saved conversations (only when you ask; history is never removed automatically)."""
    chat_history_service.delete_conversation(db, user, conversation_id)
    log_event(db, action="CHAT_DELETE", resource_type="CHAT", actor=user, request=request)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------------------------- voice (Milestone 3)
AUDIO_TYPES = {
    "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/mpeg": "mp3", "audio/mp3": "mp3",
    "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/aac": "aac", "audio/x-m4a": "m4a",
    "audio/m4a": "m4a", "video/webm": "webm",  # some browsers label microphone-only WebM as video/webm
}


@router.post("/voice/transcribe", response_model=TranscriptionOut)
async def transcribe(request: Request, file: UploadFile = File(...), language: str = Form("en"),
                     fallback: str = Form("en"), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Speech to text for voice questions. Send a short recording (WebM/Ogg/MP4/WAV/MP3) and the spoken language,
    or language=auto to recognise which of the six languages was spoken (`fallback` is used if it cannot tell)."""
    auto = language.strip().lower() == "auto"
    try:
        language = None if auto else validate_language(language)
        fallback = validate_language(fallback)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    mime = (file.content_type or "").split(";")[0].strip().lower()
    if mime not in AUDIO_TYPES:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Please send a WebM, Ogg, MP4, WAV or MP3 recording")
    content = await file.read(settings.VOICE_MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(content) > settings.VOICE_MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="The recording is too long. Please keep it under 2 minutes.")
    if len(content) < 200:
        raise HTTPException(status_code=422, detail="The recording is empty. Please try again and speak after the tone.")
    _guard(db, user)
    text, spoken = voice_service.transcribe_detect(content, f"voice.{AUDIO_TYPES[mime]}", mime, language, fallback)
    log_event(db, action="AI_TRANSCRIBE", resource_type="AI", actor=user, request=request,
              details=f"auto->{spoken}" if auto else spoken)
    return TranscriptionOut(text=text, language=spoken, detected=auto)


@router.post("/voice/speak", response_class=Response,
             responses={200: {"content": {"audio/mpeg": {}}, "description": "MP3 audio"}})
def speak(data: SpeakRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Text to speech in the chosen language, as MP3. Speech already generated is served from the cache for free."""
    audio = voice_service.cached_speech(data.text, data.language)
    if audio is None:
        _guard(db, user)
        audio = voice_service.synthesize(data.text, data.language)
        log_event(db, action="AI_SPEAK", resource_type="AI", actor=user, request=request, details=data.language)
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=86400"})
