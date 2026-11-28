"""Named entities in reviewed textbook lessons, separate from HSK vocabulary."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.sql import func
from app.db.database import Base


class LessonProperNoun(Base):
    __tablename__ = "lesson_proper_nouns"
    __table_args__ = (
        UniqueConstraint("lesson_id", "hanzi", name="uq_lesson_proper_noun_hanzi"),
        UniqueConstraint("lesson_id", "order_index", name="uq_lesson_proper_noun_order"),
    )

    id = Column(Integer, primary_key=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    hanzi = Column(String(100), nullable=False)
    pinyin = Column(String(200), nullable=False)
    meaning_vi = Column(String(255), nullable=False)
    source_pdf_page = Column(Integer, nullable=False)
    order_index = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
