"""In-app notifications (the bell in the header) and the cached personalised recommendations."""
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.mixins import CreatedAt, UUIDPrimaryKey, utcnow


class Notification(UUIDPrimaryKey, CreatedAt, Base):
    """A message for one user. `kind` + `params_json` let the interface show it in the reader's language."""

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_created", "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)  # MISSED_DOSE, EMERGENCY_ALERT_SENT, ...
    params_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    link: Mapped[Optional[str]] = mapped_column(String(255))
    read_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class HealthRecommendation(UUIDPrimaryKey, CreatedAt, Base):
    """AI-written personal health tips for one user in one language, refreshed at most once a day."""

    __tablename__ = "health_recommendations"
    __table_args__ = (UniqueConstraint("user_id", "language_code", name="uq_recommendation_user_language"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    language_code: Mapped[str] = mapped_column(String(10), nullable=False)
    result_json: Mapped[str] = mapped_column(Text, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
