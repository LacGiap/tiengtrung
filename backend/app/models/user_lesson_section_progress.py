from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.sql import func

from app.db.database import Base


class UserLessonSectionProgress(Base):
    __tablename__ = "user_lesson_section_progress"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "lesson_id",
            "section_key",
            name="uq_user_lesson_section_progress",
        ),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    lesson_id = Column(
        Integer,
        ForeignKey(
            "lessons.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    section_key = Column(
        String(50),
        nullable=False,
    )

    completed = Column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )

    score = Column(
        Integer,
        nullable=True,
    )

    completed_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
