"""Personalised health recommendations (Milestone 3).

Two layers:
1. Rules (always available, no AI): follow-up reminders from the patient's own documents and medicines, and
   knowledge-base articles ranked for their age, gender, conditions and the season.
2. AI tips (optional): 4-6 short personal tips written by the model in the patient's language from the same
   signals. Only de-identified signals are sent (age band, gender, condition and medicine names, season), never
   names or documents. Tips are cached per language and refreshed at most once a day, or when the signals change.
"""
import hashlib
import json
import logging
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models import (
    Caregiver, DocumentAnalysis, HealthcareContent, HealthRecommendation, MedicalDocument, MedicationSchedule,
    PatientProfile,
)
from app.models.enums import AnalysisStatus, ContentStatus
from app.models.mixins import utcnow
from app.schemas.care import FollowUp, PersonalTips, RecommendationsOut, RecommendedContent
from app.services import ai_service, medication_service
from app.services.knowledge_service import keywords

logger = logging.getLogger("recommendations")
TIPS_MAX_AGE = timedelta(hours=24)

SEASON_TERMS = {
    "summer": ["heat", "dehydration", "sunstroke", "ors", "water"],
    "monsoon": ["dengue", "malaria", "mosquito", "diarrhoea", "diarrhea", "typhoid", "water"],
    "post_monsoon": ["dengue", "chikungunya", "mosquito", "malaria", "fever"],
    "winter": ["cold", "cough", "pneumonia", "asthma", "flu", "breathing"],
}


def season_for(day: date) -> str:
    m = day.month
    if 3 <= m <= 5:
        return "summer"
    if 6 <= m <= 9:
        return "monsoon"
    if m in (10, 11):
        return "post_monsoon"
    return "winter"


@dataclass
class Signals:
    age: int | None = None
    gender: str | None = None
    conditions: list[str] = field(default_factory=list)
    medicines: list[str] = field(default_factory=list)
    season: str = "winter"
    adherence: int | None = None
    missed_week: int = 0
    keys: list[str] = field(default_factory=list)

    def fingerprint(self, language: str) -> str:
        band = None if self.age is None else min(self.age // 10 * 10, 80)
        raw = json.dumps([language, band, self.gender, sorted(self.conditions), sorted(self.medicines), self.season,
                          None if self.adherence is None else self.adherence >= 80], ensure_ascii=False)
        return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _age(dob: date | None, today: date) -> int | None:
    if not dob:
        return None
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def _analyses(db: Session, patient: PatientProfile, language: str) -> list[tuple[MedicalDocument, dict]]:
    """Latest completed AI reading of each of the patient's documents (the user's language preferred)."""
    rows = (db.query(DocumentAnalysis, MedicalDocument)
            .join(MedicalDocument, MedicalDocument.id == DocumentAnalysis.document_id)
            .filter(MedicalDocument.patient_id == patient.id, DocumentAnalysis.status == AnalysisStatus.COMPLETED.value)
            .order_by(DocumentAnalysis.completed_at.desc()).limit(40).all())
    best: dict = {}
    for analysis, doc in rows:
        if doc.id not in best or (analysis.language_code == language and best[doc.id][0].language_code != language):
            best[doc.id] = (analysis, doc)
    out = []
    for analysis, doc in best.values():
        try:
            out.append((doc, {**json.loads(analysis.result_json or "{}"), "_language": analysis.language_code}))
        except ValueError:
            continue
    return out


def collect_signals(db: Session, patient: PatientProfile, analyses, today: date) -> Signals:
    s = Signals(age=_age(patient.date_of_birth, today), gender=(patient.gender or "").strip().lower() or None,
                season=season_for(today))
    for _, result in analyses:
        for c in (result.get("entities") or {}).get("conditions", []):
            name = (c.get("name") or "").strip()
            if name and name.lower() not in {x.lower() for x in s.conditions}:
                s.conditions.append(name)
    s.conditions = s.conditions[:8]
    s.medicines = sorted({m.name for m in db.query(MedicationSchedule).filter(
        MedicationSchedule.patient_id == patient.id, MedicationSchedule.is_active.is_(True))})[:12]
    week = medication_service.adherence(db, patient, 7)
    s.adherence = week.percent
    s.missed_week = sum(d.missed for d in week.days)

    if s.age is not None:
        s.keys.append("AGE_60_PLUS" if s.age >= 60 else "AGE_CHILD" if s.age < 13 else "AGE")
    if s.gender:
        s.keys.append("GENDER")
    if s.conditions:
        s.keys.append("CONDITIONS")
    if s.medicines:
        s.keys.append("MEDICINES")
    s.keys.append("SEASON")
    return s


# ----------------------------------------------------------------------------- follow-ups
def follow_ups(db: Session, patient: PatientProfile, analyses, signals: Signals, today: date) -> list[FollowUp]:
    out: list[FollowUp] = []
    recent = sorted(analyses, key=lambda x: x[0].document_date or x[0].created_at.date(), reverse=True)
    for doc, result in recent:
        advice = ((result.get("entities") or {}).get("follow_up") or "").strip()
        when = doc.document_date or doc.created_at.date()
        if advice and (today - when).days <= 180:
            out.append(FollowUp(kind="DOCTOR_ADVICE", priority=1, link=f"/documents/{doc.id}/explain?lang={result['_language']}",
                                params={"text": advice, "document": doc.document_name, "date": when.isoformat()}))
    out = out[:3]

    schedules = db.query(MedicationSchedule).filter(MedicationSchedule.patient_id == patient.id,
                                                    MedicationSchedule.is_active.is_(True)).all()
    for m in schedules:
        if m.end_date and today <= m.end_date <= today + timedelta(days=3):
            out.append(FollowUp(kind="COURSE_ENDING", priority=2, link="/medications",
                                params={"medicine": m.name, "date": m.end_date.isoformat()}))
    if signals.adherence is not None and signals.adherence < 80 and signals.missed_week >= 2:
        out.append(FollowUp(kind="ADHERENCE_LOW", priority=2, link="/medications",
                            params={"percent": signals.adherence, "missed": signals.missed_week}))
    if not schedules:
        with_meds = [(d, r) for d, r in recent if (r.get("entities") or {}).get("medications")]
        if with_meds:
            doc, result = with_meds[0]
            out.append(FollowUp(kind="ADD_MEDICINES", priority=2, params={"document": doc.document_name},
                                link=f"/medications?import={doc.id}&lang={result['_language']}"))
    has_caregiver = db.query(Caregiver.id).filter(Caregiver.patient_id == patient.id).first() is not None
    if schedules and not has_caregiver:
        out.append(FollowUp(kind="ADD_CAREGIVER", priority=3, link="/medications#caregivers"))
    if not patient.emergency_contact_phone and not has_caregiver:
        out.append(FollowUp(kind="ADD_EMERGENCY_CONTACT", priority=3, link="/profile"))
    if signals.age is None:
        out.append(FollowUp(kind="COMPLETE_PROFILE", priority=4, link="/profile"))
    elif signals.age >= 30:
        out.append(FollowUp(kind="NCD_SCREENING", priority=4, params={"age": signals.age}))
    return sorted(out, key=lambda f: f.priority)[:6]


# ----------------------------------------------------------------------------- knowledge-base picks
def rank_content(db: Session, signals: Signals, language: str, limit: int = 6) -> list[RecommendedContent]:
    rows = (db.query(HealthcareContent)
            .filter(HealthcareContent.status == ContentStatus.PUBLISHED.value,
                    HealthcareContent.language_code.in_({language, "en"})).limit(400).all())
    # Prefer the user's language: drop the English item when its translation is also published.
    groups = {r.translation_group_id or r.id for r in rows if r.language_code == language}
    rows = [r for r in rows if r.language_code == language or (r.translation_group_id or r.id) not in groups]

    condition_terms = {c: keywords(c, 4) for c in signals.conditions}
    season_terms = SEASON_TERMS[signals.season]
    female = signals.gender in {"female", "f", "woman"}

    scored = []
    for item in rows:
        text = f"{item.title} {item.body}".lower()
        title = item.title.lower()
        best = (1, "GENERAL", "")
        for cond, terms in condition_terms.items():
            hits = sum(3 * (t in title) + (t in text) for t in terms)
            if hits:
                best = max(best, (10 + hits, "CONDITION", cond))
        if signals.age is not None and signals.age >= 60 and item.category == "ELDERLY_CARE":
            best = max(best, (9, "AGE", ""))
        if signals.age is not None and signals.age < 13 and item.category == "CHILD_HEALTHCARE":
            best = max(best, (9, "AGE", ""))
        if female and signals.age is not None and 18 <= signals.age <= 45 and item.category == "MATERNAL_HEALTH":
            best = max(best, (5, "AGE", ""))
        season_hits = sum(t in text for t in season_terms)
        if season_hits:
            best = max(best, (4 + min(season_hits, 3), "SEASON", signals.season))
        if item.category == "PREVENTIVE_HEALTHCARE":
            best = max(best, (3, "PREVENTION", ""))
        scored.append((best, item))

    scored.sort(key=lambda x: (x[0][0], x[1].language_code == language), reverse=True)
    picked, per_category = [], {}
    for (score, reason, param), item in scored:
        if per_category.get(item.category, 0) >= 2:
            continue
        per_category[item.category] = per_category.get(item.category, 0) + 1
        picked.append(RecommendedContent(id=item.id, title=item.title, body_preview=item.body[:220], category=item.category,
                                         content_type=item.content_type, language_code=item.language_code,
                                         reason=reason, reason_param=param))
        if len(picked) >= limit:
            break
    return picked


# ----------------------------------------------------------------------------- AI tips
TIPS_RULES = ai_service.BASE_RULES + """

You now write short personal health-awareness tips for one person, from a few facts about them.
- Practical, safe, everyday actions: food, water, hygiene, sleep, activity, checkups, taking medicines exactly as the
  doctor wrote, seasonal protection. Suit rural India: low cost, locally available foods, the nearest PHC / ASHA worker.
- Never diagnose, never name a new medicine or dose, never say to stop or change a medicine.
- Each tip: a short title, 2-3 short sentences, a category, and a short reason that names which fact it is for.
- If a fact is missing, give good general tips for the season instead of guessing."""


def generate_tips(signals: Signals, language: str) -> PersonalTips:
    facts = [
        f"Age: {signals.age}" if signals.age is not None else "Age: not known",
        f"Gender: {signals.gender}" if signals.gender else "Gender: not known",
        f"Health conditions from their documents: {', '.join(signals.conditions) or 'none recorded'}",
        f"Medicines they take now: {', '.join(signals.medicines) or 'none recorded'}",
        f"Season in India now: {signals.season.replace('_', '-')}",
        f"Medicines taken on time this week: {signals.adherence}%" if signals.adherence is not None else "",
    ]
    task = (f"Write 4 to 6 personal health tips in {ai_service.language_name(language)} for this person:\n"
            + "\n".join(f"- {f}" for f in facts if f))
    return ai_service.run_structured(TIPS_RULES, [{"type": "text", "text": task}], PersonalTips, max_tokens=2500,
                                     temperature=0.5)


def _cached(db: Session, user_id, language: str) -> HealthRecommendation | None:
    return (db.query(HealthRecommendation)
            .filter(HealthRecommendation.user_id == user_id, HealthRecommendation.language_code == language).first())


def build(db: Session, patient: PatientProfile, language: str, refresh_tips: bool = False) -> RecommendationsOut:
    today = medication_service.local_now().date()
    analyses = _analyses(db, patient, language)
    signals = collect_signals(db, patient, analyses, today)
    fingerprint = signals.fingerprint(language)

    row = _cached(db, patient.user_id, language)
    if refresh_tips:
        tips = generate_tips(signals, language)  # raises a clear AIError when AI is off or fails
        payload = json.dumps({"fingerprint": fingerprint, **tips.model_dump()}, ensure_ascii=False)
        if row is None:
            row = HealthRecommendation(user_id=patient.user_id, language_code=language, result_json=payload)
            db.add(row)
        else:
            row.result_json, row.generated_at = payload, utcnow()
        db.commit()
        db.refresh(row)

    tips, stale, generated_at = [], True, None
    if row is not None:
        data = json.loads(row.result_json)
        tips = PersonalTips.model_validate({"tips": data.get("tips", [])}).tips
        generated_at = row.generated_at
        age = utcnow() - (generated_at if generated_at.tzinfo else generated_at.replace(tzinfo=utcnow().tzinfo))
        stale = age > TIPS_MAX_AGE or data.get("fingerprint") != fingerprint

    return RecommendationsOut(
        language=language, season=signals.season, signals=signals.keys,
        tips=tips, tips_source="ai" if tips else "none", tips_generated_at=generated_at,
        tips_stale=stale and ai_service.ai_enabled(),
        follow_ups=follow_ups(db, patient, analyses, signals, today),
        content=rank_content(db, signals, language),
    )
