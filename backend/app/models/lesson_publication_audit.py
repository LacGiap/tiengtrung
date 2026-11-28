"""Teacher-initiated, single publication decision, never AI-triggered."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func
from app.db.database import Base


class LessonPublicationAudit(Base):
    __tablename__ = "lesson_publication_audits"
    __table_args__ = (UniqueConstraint("lesson_id", name="uq_lesson_publication_once"),)

    id = Column(Integer, primary_key=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="RESTRICT"), nullable=False, index=True)
    published_by_id = Column(Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    content_sha256 = Column(String(64), nullable=False)
    checklist = Column(JSON, nullable=False)
    content_counts = Column(JSON, nullable=False)
    published_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
