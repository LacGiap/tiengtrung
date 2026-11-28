"""Durable Teacher-only backup of a lesson removed from live course content.

No foreign key to lessons, so the archive survives physical deletion.
"""
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint, func
from app.db.database import Base


class LessonDeletionArchive(Base):
    __tablename__ = "lesson_deletion_archives"
    __table_args__ = (UniqueConstraint("original_lesson_id", name="uq_deleted_lesson_original_id"),)

    id = Column(Integer, primary_key=True)
    original_lesson_id = Column(Integer, nullable=False, index=True)
    course_id = Column(Integer, nullable=False)
    title = Column(String(255), nullable=False)
    deleted_by_id = Column(Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    was_published = Column(Boolean, nullable=False)
    had_pdf_records = Column(Boolean, nullable=False)
    content_sha256 = Column(String(64), nullable=False)
    snapshot = Column(JSON, nullable=False)
    deleted_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
