"""Milestone 3 schemas: medication reminders, caregivers, notifications, emergency alerts and recommendations."""
import json
import re
import uuid
from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import MedicineForm
from app.utils.validators import normalize_phone, validate_language

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
FoodRule = Literal["", "before", "after", "with", "empty_stomach"]


def _required_phone(value: str) -> str:
    phone = normalize_phone(value)
    if not phone:
        raise ValueError("Phone number is required")
    return phone


def _clean_times(values: list[str]) -> list[str]:
    out = set()
    for raw in values:
        value = raw.strip()
        if len(value) == 4 and value[1] == ":":  # "8:00" -> "08:00"
            value = "0" + value
        if not _TIME_RE.match(value):
            raise ValueError(f"'{raw}' is not a time like 08:00")
        out.add(value)
    return sorted(out)


# ----------------------------------------------------------------------------- medication schedules
class MedicationBase(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    dosage: str = Field(default="", max_length=100)
    form: MedicineForm = MedicineForm.TABLET
    food: FoodRule = ""
    instructions: Optional[str] = Field(default=None, max_length=1000)
    times: list[str] = Field(default_factory=list, max_length=8)
    as_needed: bool = False
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    notify_caregivers: bool = True

    @field_validator("name", "dosage")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("times")
    @classmethod
    def _times(cls, v: list[str]) -> list[str]:
        return _clean_times(v)


class MedicationCreate(MedicationBase):
    model_config = ConfigDict(extra="forbid")
    source_document_id: Optional[uuid.UUID] = None
    duration_days: Optional[int] = Field(default=None, ge=1, le=3650, description="Sets end_date from start_date")

    @model_validator(mode="after")
    def _check(self):
        if not self.as_needed and not self.times:
            raise ValueError("Choose at least one time, or mark the medicine as 'only when needed'")
        if self.as_needed:
            self.times = []
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("The end date cannot be before the start date")
        return self


class MedicationBulkCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[MedicationCreate] = Field(min_length=1, max_length=30)


class MedicationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    dosage: Optional[str] = Field(default=None, max_length=100)
    form: Optional[MedicineForm] = None
    food: Optional[FoodRule] = None
    instructions: Optional[str] = Field(default=None, max_length=1000)
    times: Optional[list[str]] = Field(default=None, max_length=8)
    as_needed: Optional[bool] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_active: Optional[bool] = None
    notify_caregivers: Optional[bool] = None

    @field_validator("times")
    @classmethod
    def _times(cls, v):
        return None if v is None else _clean_times(v)


class MedicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    dosage: str
    form: str
    food: str
    instructions: Optional[str]
    times: list[str]
    as_needed: bool
    start_date: date
    end_date: Optional[date]
    is_active: bool
    notify_caregivers: bool
    source_document_id: Optional[uuid.UUID]
    created_at: datetime

    @field_validator("times", mode="before")
    @classmethod
    def _split(cls, v):
        return [t for t in v.split(",") if t] if isinstance(v, str) else v


class DoseMark(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dose_date: date
    dose_time: str
    status: Literal["TAKEN", "SKIPPED"]

    @field_validator("dose_time")
    @classmethod
    def _time(cls, v):
        return _clean_times([v])[0]


class DoseOut(BaseModel):
    schedule_id: uuid.UUID
    name: str
    dosage: str
    form: str
    food: str
    instructions: Optional[str]
    dose_date: date
    dose_time: str
    status: Literal["TAKEN", "SKIPPED", "MISSED", "DUE", "UPCOMING"]
    recorded_at: Optional[datetime] = None


class Adherence(BaseModel):
    taken: int
    skipped: int
    missed: int
    remaining: int


class TodayOut(BaseModel):
    date: date
    now: str = Field(description="Current local time, HH:MM")
    doses: list[DoseOut]
    as_needed: list[MedicationOut]
    adherence: Adherence


class AdherenceDay(BaseModel):
    date: date
    scheduled: int
    taken: int
    skipped: int
    missed: int


class AdherenceOut(BaseModel):
    days: list[AdherenceDay]
    percent: Optional[int] = Field(description="Doses taken out of doses already due, over the period; null if none")


# ----------------------------------------------------------------------------- caregivers
class CaregiverCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=150)
    relation: Optional[str] = Field(default=None, max_length=60)
    phone: str
    language_code: str = "en"
    notify_missed_doses: bool = True
    notify_emergency: bool = True

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return _required_phone(v)

    @field_validator("language_code")
    @classmethod
    def _lang(cls, v):
        return validate_language(v)


class CaregiverUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    relation: Optional[str] = Field(default=None, max_length=60)
    phone: Optional[str] = None
    language_code: Optional[str] = None
    notify_missed_doses: Optional[bool] = None
    notify_emergency: Optional[bool] = None

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        return None if v is None else _required_phone(v)

    @field_validator("language_code")
    @classmethod
    def _lang(cls, v):
        return None if v is None else validate_language(v)


class CaregiverOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    relation: Optional[str]
    phone: str
    language_code: str
    notify_missed_doses: bool
    notify_emergency: bool
    created_at: datetime


# ----------------------------------------------------------------------------- notifications
class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    kind: str
    params: dict[str, Any]
    link: Optional[str]
    read_at: Optional[datetime]
    created_at: datetime

    @model_validator(mode="before")
    @classmethod
    def _params(cls, data):
        if hasattr(data, "params_json"):
            return {"id": data.id, "kind": data.kind, "params": json.loads(data.params_json or "{}"), "link": data.link,
                    "read_at": data.read_at, "created_at": data.created_at}
        return data


class NotificationList(BaseModel):
    items: list[NotificationOut]
    unread: int


# ----------------------------------------------------------------------------- emergency
class EmergencyAlertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy_m: Optional[float] = Field(default=None, ge=0, le=100000)


class AlertRecipient(BaseModel):
    name: str
    phone: str
    sent: bool


class EmergencyAlertOut(BaseModel):
    recipients: list[AlertRecipient]
    location_link: Optional[str]


class EmergencyContacts(BaseModel):
    emergency_contact_name: Optional[str]
    emergency_contact_phone: Optional[str]
    caregivers: list[CaregiverOut]


# ----------------------------------------------------------------------------- recommendations
class PersonalTip(BaseModel):
    """Also the structured-output format for the AI, so every field is required."""
    title: str = Field(description="Short headline in the target language, max 8 words")
    body: str = Field(description="2-3 short, practical sentences in the target language")
    category: Literal["GENERAL_HEALTH", "MATERNAL_HEALTH", "CHILD_HEALTHCARE", "ELDERLY_CARE",
                      "PREVENTIVE_HEALTHCARE", "COMMON_DISEASES"]
    reason: str = Field(description="Why this tip fits this person, in a few target-language words, e.g. 'For your blood pressure'")


class PersonalTips(BaseModel):
    tips: list[PersonalTip] = Field(description="4 to 6 tips, most useful first")


class FollowUp(BaseModel):
    kind: str = Field(description="Interface key, e.g. DOCTOR_ADVICE, COURSE_ENDING, ADHERENCE_LOW")
    params: dict[str, Any] = {}
    priority: int = Field(description="1 = most important")
    link: Optional[str] = None


class RecommendedContent(BaseModel):
    id: uuid.UUID
    title: str
    body_preview: str
    category: str
    content_type: str
    language_code: str
    reason: str = Field(description="Interface key for why it was picked, e.g. CONDITION, AGE, SEASON, GENERAL")
    reason_param: str = ""


class RecommendationsOut(BaseModel):
    language: str
    season: str
    signals: list[str] = Field(description="What the advice is based on (interface keys), e.g. AGE_60_PLUS, CONDITIONS")
    tips: list[PersonalTip]
    tips_source: Literal["ai", "none"]
    tips_generated_at: Optional[datetime]
    tips_stale: bool
    follow_ups: list[FollowUp]
    content: list[RecommendedContent]
