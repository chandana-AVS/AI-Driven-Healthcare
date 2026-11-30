"""Family members or neighbours who are told by SMS when the patient misses a dose or asks for help."""
import uuid
from typing import Optional

from sqlalchemy import Boolean, ForeignKey, String, Uuid, true
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.mixins import CreatedAt, UUIDPrimaryKey


class Caregiver(UUIDPrimaryKey, CreatedAt, Base):
    __tablename__ = "caregivers"

    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("patient_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    relation: Mapped[Optional[str]] = mapped_column(String(60))  # e.g. son, daughter, neighbour
    phone: Mapped[str] = mapped_column(String(20), nullable=False)
    language_code: Mapped[str] = mapped_column(String(10), nullable=False, default="en")  # language of their SMS
    notify_missed_doses: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
    notify_emergency: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())
