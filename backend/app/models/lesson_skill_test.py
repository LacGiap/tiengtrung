from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class LessonSkillTestAttempt(Base):
    """Stores end-of-lesson multi-skill assessment attempts (Vocabulary, Listening, Speaking)."""

    __tablename__ = "lesson_skill_test_attempts"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    lesson_id: Mapped[int] = mapped_column(
        ForeignKey("lessons.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    vocab_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    vocab_correct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    vocab_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    listening_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    listening_correct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    listening_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    speaking_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    speaking_correct: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    speaking_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    overall_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    details_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )
