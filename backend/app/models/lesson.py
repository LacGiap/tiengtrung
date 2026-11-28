from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base


class Lesson(Base):
    __tablename__ = "lessons"

    __table_args__ = (
        UniqueConstraint(
            "course_id",
            "lesson_number",
            name="uq_course_lesson_number",
        ),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    course_id = Column(
        Integer,
        ForeignKey(
            "courses.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    lesson_number = Column(
        Integer,
        nullable=False,
    )

    title = Column(
        String(200),
        nullable=False,
    )

    objective = Column(
        Text,
        nullable=True,
    )

    estimated_minutes = Column(
        Integer,
        default=30,
        nullable=False,
    )

    is_published = Column(
        Boolean,
        default=False,
        nullable=False,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    course = relationship(
        "Course",
        back_populates="lessons",
    )
    vocabularies = relationship(
    "Vocabulary",
    back_populates="lesson",
    cascade="all, delete-orphan",
)

    grammar_points = relationship(
    "GrammarPoint",
    back_populates="lesson",
    cascade="all, delete-orphan",
)
    exercises = relationship(
    "Exercise",
    back_populates="lesson",
    cascade="all, delete-orphan",
)