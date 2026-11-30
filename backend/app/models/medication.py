"""Medication reminders (Milestone 3): a patient's medicine schedules and the log of each dose."""
import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, Uuid, true
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.mixins import CreatedAt, UUIDPrimaryKey, utcnow


class MedicationSchedule(UUIDPrimaryKey, CreatedAt, Base):
    """One medicine the patient takes, with the local wall-clock times it is due each day."""

    __tablename__ = "medication_schedules"
    __table_args__ = (Index("ix_med_schedules_patient_active", "patient_id", "is_active"),)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("patient_profiles.id", ondelete="CASCADE"), nullable=False
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    source_document_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid, ForeignKey("medical_documents.id", ondelete="SET NULL")
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    dosage: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    form: Mapped[str] = mapped_column(String(20), nullable=False, default="tablet")
    food: Mapped[str] = mapped_column(String(20), nullable=False, default="")  # before / after / with / empty_stomach
    instructions: Mapped[Optional[str]] = mapped_column(Text)
    # Comma-separated "HH:MM" local times, sorted, e.g. "08:00,20:00". Empty for as-needed medicines.
    times: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    as_needed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[Optional[date]] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    notify_caregivers: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    # Doses that were already overdue before this moment are never counted as missed (set on create and whenever the
    # times change), so adding a medicine at noon does not "miss" its 08:00 dose or alert caregivers.
    tracking_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    @property
    def time_list(self) -> list[str]:
        return [t for t in self.times.split(",") if t]


class DoseLog(UUIDPrimaryKey, CreatedAt, Base):
    """What happened to one scheduled dose: TAKEN or SKIPPED (by the patient) or MISSED (by the reminder sweep)."""

    __tablename__ = "medication_dose_logs"
    __table_args__ = (
        UniqueConstraint("schedule_id", "dose_date", "dose_time", name="uq_dose_schedule_slot"),
        Index("ix_dose_logs_patient_date", "patient_id", "dose_date"),
    )

    schedule_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("medication_schedules.id", ondelete="CASCADE"), nullable=False
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("patient_profiles.id", ondelete="CASCADE"), nullable=False
    )
    dose_date: Mapped[date] = mapped_column(Date, nullable=False)
    dose_time: Mapped[str] = mapped_column(String(5), nullable=False)  # "HH:MM"
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    recorded_by: Mapped[Optional[uuid.UUID]] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    caregivers_notified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
