from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )

    current_level: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    target_level: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    learning_goal: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    daily_minutes: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    main_focus: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    user = relationship(
        "User",
        back_populates="profile",
    )