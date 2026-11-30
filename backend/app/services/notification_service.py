"""In-app notifications and SMS texts for caregivers, in the six supported languages.

The SMS wording is fixed (not AI-generated) so it is predictable, short and free to send. Notifications for app
users store only a `kind` and parameters; the interface writes the sentence in the reader's own language.
"""
import json
import logging
import uuid

from sqlalchemy.orm import Session

from app.models import Notification
from app.models.mixins import utcnow
from app.services.sms_service import SMSError, send_sms

logger = logging.getLogger("notifications")

APP = "Rural Health Assistant"

MISSED_DOSE_SMS = {
    "en": "{app}: {patient} has not marked {medicine} (due {time}) as taken. Please check on them.",
    "hi": "{app}: {patient} ने {time} बजे की दवा {medicine} लेने का निशान नहीं लगाया है। कृपया उनसे बात करें।",
    "te": "{app}: {patient} గారు {time} కి వేసుకోవాల్సిన {medicine} మందు వేసుకున్నట్టు గుర్తు పెట్టలేదు. దయచేసి ఒకసారి చూడండి.",
    "ta": "{app}: {patient} {time} மணிக்கு எடுக்க வேண்டிய {medicine} மருந்தை எடுத்ததாகக் குறிக்கவில்லை. தயவுசெய்து அவரைக் கவனியுங்கள்.",
    "kn": "{app}: {patient} ಅವರು {time} ಕ್ಕೆ ತೆಗೆದುಕೊಳ್ಳಬೇಕಾದ {medicine} ಔಷಧಿಯನ್ನು ತೆಗೆದುಕೊಂಡಿರುವುದಾಗಿ ಗುರುತಿಸಿಲ್ಲ. ದಯವಿಟ್ಟು ಅವರನ್ನು ವಿಚಾರಿಸಿ.",
    "ml": "{app}: {patient} {time}-ന് കഴിക്കേണ്ട {medicine} മരുന്ന് കഴിച്ചതായി രേഖപ്പെടുത്തിയിട്ടില്ല. ദയവായി അവരെ ശ്രദ്ധിക്കുക.",
}

EMERGENCY_SMS = {
    "en": "{app} EMERGENCY: {patient} needs help now. Location: {location}. Call them, or call 108.",
    "hi": "{app} आपातकाल: {patient} को अभी मदद चाहिए। स्थान: {location}। उन्हें फ़ोन करें या 108 पर कॉल करें।",
    "te": "{app} అత్యవసరం: {patient} గారికి ఇప్పుడే సహాయం కావాలి. స్థలం: {location}. వారికి లేదా 108 కి కాల్ చేయండి.",
    "ta": "{app} அவசரம்: {patient} அவர்களுக்கு இப்போதே உதவி தேவை. இடம்: {location}. அவரை அல்லது 108-ஐ அழைக்கவும்.",
    "kn": "{app} ತುರ್ತು: {patient} ಅವರಿಗೆ ಈಗಲೇ ಸಹಾಯ ಬೇಕು. ಸ್ಥಳ: {location}. ಅವರಿಗೆ ಅಥವಾ 108 ಗೆ ಕರೆ ಮಾಡಿ.",
    "ml": "{app} അടിയന്തരം: {patient}-ന് ഇപ്പോൾ സഹായം വേണം. സ്ഥലം: {location}. അവരെയോ 108-നെയോ വിളിക്കുക.",
}

LOCATION_NOT_SHARED = {
    "en": "not shared", "hi": "साझा नहीं किया गया", "te": "పంచుకోలేదు", "ta": "பகிரப்படவில்லை",
    "kn": "ಹಂಚಿಕೊಂಡಿಲ್ಲ", "ml": "പങ്കിട്ടിട്ടില്ല",
}


def missed_dose_sms(language: str, patient: str, medicine: str, time: str) -> str:
    return MISSED_DOSE_SMS.get(language, MISSED_DOSE_SMS["en"]).format(app=APP, patient=patient, medicine=medicine, time=time)


def emergency_sms(language: str, patient: str, location_link: str | None) -> str:
    location = location_link or LOCATION_NOT_SHARED.get(language, LOCATION_NOT_SHARED["en"])
    return EMERGENCY_SMS.get(language, EMERGENCY_SMS["en"]).format(app=APP, patient=patient, location=location)


def try_send_sms(phone: str, body: str) -> bool:
    """Send one SMS; failures are logged (without the text) and reported as False instead of raising."""
    try:
        send_sms(phone, body)
        return True
    except SMSError as exc:
        logger.error("SMS to caregiver failed: %s", exc)
    except Exception:  # noqa: BLE001 - a broken provider must never stop reminders or an emergency alert
        logger.exception("SMS provider error")
    return False


def notify(db: Session, user_id: uuid.UUID, kind: str, params: dict | None = None, link: str | None = None) -> Notification:
    item = Notification(user_id=user_id, kind=kind, params_json=json.dumps(params or {}, ensure_ascii=False), link=link)
    db.add(item)
    return item


def list_for(db: Session, user_id: uuid.UUID, limit: int = 30) -> tuple[list[Notification], int]:
    q = db.query(Notification).filter(Notification.user_id == user_id)
    items = q.order_by(Notification.created_at.desc()).limit(limit).all()
    unread = q.filter(Notification.read_at.is_(None)).count()
    return items, unread


def mark_read(db: Session, user_id: uuid.UUID, notification_id: uuid.UUID | None = None) -> None:
    q = db.query(Notification).filter(Notification.user_id == user_id, Notification.read_at.is_(None))
    if notification_id:
        q = q.filter(Notification.id == notification_id)
    q.update({Notification.read_at: utcnow()}, synchronize_session=False)
    db.commit()
