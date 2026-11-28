"""Unapproved structured extractions from source PDF pages.

NEVER join this model into student-facing queries. Teacher must approve and
explicitly publish vetted lesson content through a separate future workflow.
"""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.sql import func
from app.db.database import Base


class TextbookExtractionDraft(Base):
    __tablename__ = "textbook_extraction_drafts"

    id = Column(Integer, primary_key=True)
    material_id = Column(
        Integer, ForeignKey("textbook_materials.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    lesson_id = Column(
        Integer, ForeignKey("lessons.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    created_by_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
    )
    page_start = Column(Integer, nullable=False)
    page_end = Column(Integer, nullable=False)
    model_name = Column(String(100), nullable=False)
    status = Column(String(30), default="draft", server_default="draft", nullable=False)
    extracted_data = Column(JSON, nullable=False)
    teacher_edited_data = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
