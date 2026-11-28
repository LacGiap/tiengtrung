from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.sql import func

from app.db.database import Base


class UserLessonProgress(Base):
    __tablename__ = "user_lesson_progress"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "lesson_id",
            name="uq_user_lesson_progress",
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
    )

    lesson_id = Column(
        Integer,
        ForeignKey(
            "lessons.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    status = Column(
        String(20),
        default="not_started",
        nullable=False,
    )

    progress_percent = Column(
        Integer,
        default=0,
        nullable=False,
    )

    started_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )
    stage_key = Column(String(64), nullable=True)
    stage_label = Column(String(200), nullable=True)

    completed_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
