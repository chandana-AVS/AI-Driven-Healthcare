"""Milestone 3: AI recommendation engine (personal tips, follow-ups, relevant health content)."""
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_patient
from app.models import PatientProfile
from app.schemas.care import RecommendationsOut
from app.services import ai_service, recommendation_service
from app.services.audit_service import log_event
from app.utils.validators import validate_language

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])


def _language(value: str | None, patient: PatientProfile) -> str:
    return validate_language(value or patient.user.preferred_language or "en")


@router.get("", response_model=RecommendationsOut)
def get_recommendations(language: str | None = Query(None), patient: PatientProfile = Depends(get_current_patient),
                        db: Session = Depends(get_db)):
    """Fast: rule-based follow-ups and content, plus the cached AI tips. `tips_stale` says a refresh is worthwhile."""
    return recommendation_service.build(db, patient, _language(language, patient))


@router.post("/refresh", response_model=RecommendationsOut)
def refresh_recommendations(request: Request, language: str | None = Query(None),
                            patient: PatientProfile = Depends(get_current_patient), db: Session = Depends(get_db)):
    """Write new AI tips for the patient (one AI request)."""
    lang = _language(language, patient)
    ai_service.enforce_daily_limit(db, patient.user)
    result = recommendation_service.build(db, patient, lang, refresh_tips=True)
    log_event(db, action="AI_RECOMMEND", resource_type="AI", actor=patient.user, request=request, details=lang)
    return result
