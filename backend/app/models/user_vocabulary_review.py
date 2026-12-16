from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.sql import func

from app.db.database import Base


class UserVocabularyReview(Base):
    __tablename__ = "user_vocabulary_reviews"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "vocabulary_id",
            name="uq_user_vocabulary_review",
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

    vocabulary_id = Column(
        Integer,
        ForeignKey(
            "vocabularies.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    status = Column(
        String(30),
        nullable=False,
        default="learning",
        server_default="learning",
    )

    review_count = Column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    correct_streak = Column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    interval_days = Column(
        Integer,
        nullable=False,
        default=1,
        server_default="1",
    )

    ease_factor = Column(
        Float,
        nullable=False,
        default=2.5,
        server_default="2.5",
    )

    next_review_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    last_reviewed_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
