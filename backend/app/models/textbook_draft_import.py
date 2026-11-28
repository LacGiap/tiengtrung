"""Auditable, explicit Teacher approval of a PDF extraction draft.

This table records import-to-unpublished-lesson, NOT publication to students.
"""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func
from app.db.database import Base


class TextbookDraftImport(Base):
    __tablename__ = "textbook_draft_imports"
    __table_args__ = (UniqueConstraint("draft_id", name="uq_textbook_draft_import_draft"),)

    id = Column(Integer, primary_key=True)
    draft_id = Column(Integer, ForeignKey("textbook_extraction_drafts.id", ondelete="RESTRICT"), nullable=False)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="RESTRICT"), nullable=False, index=True)
    approved_by_id = Column(Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    content_sha256 = Column(String(64), nullable=False)
    summary = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
