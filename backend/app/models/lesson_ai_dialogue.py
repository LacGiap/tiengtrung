from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class LessonAiDialogue(Base):
    """Stores AI-generated supplemental dialogues grounded to a specific lesson's vocabulary & grammar.

    Kept strictly separate from `lesson_sections` so official textbook dialogues are never mutated.
    """

    __tablename__ = "lesson_ai_dialogues"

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

    scenario: Mapped[str] = mapped_column(String(160), nullable=False, default="Tự động theo bài")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    lines_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    matched_vocab_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    grammar_used_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    total_lesson_vocab: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    vocab_coverage_percent: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    model_used: Mapped[str] = mapped_column(String(80), nullable=False, default="")

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )
