from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base


class Exercise(Base):
    __tablename__ = "exercises"

    __table_args__ = (
        UniqueConstraint(
            "lesson_id",
            "order_index",
            name="uq_exercise_lesson_order",
        ),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    lesson_id = Column(
        Integer,
        ForeignKey(
            "lessons.id",
            ondelete="CASCADE",
        ),
        nullable=False,
    )

    exercise_type = Column(
        String(50),
        default="multiple_choice",
        nullable=False,
    )

    question = Column(
        Text,
        nullable=False,
    )

    options = Column(
        JSON,
        nullable=False,
    )

    correct_answer = Column(
        String(255),
        nullable=False,
    )

    explanation_vi = Column(
        Text,
        nullable=True,
    )

    order_index = Column(
        Integer,
        nullable=False,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    lesson = relationship(
        "Lesson",
        back_populates="exercises",
    )