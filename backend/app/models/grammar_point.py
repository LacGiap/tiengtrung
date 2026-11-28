from sqlalchemy import (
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


class GrammarPoint(Base):
    __tablename__ = "grammar_points"

    __table_args__ = (
        UniqueConstraint(
            "lesson_id",
            "order_index",
            name="uq_grammar_lesson_order",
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

    title = Column(
        String(200),
        nullable=False,
    )

    structure = Column(
        String(255),
        nullable=True,
    )

    explanation_vi = Column(
        Text,
        nullable=False,
    )

    example_hanzi = Column(
        Text,
        nullable=True,
    )

    example_pinyin = Column(
        Text,
        nullable=True,
    )

    example_meaning_vi = Column(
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
        back_populates="grammar_points",
    )