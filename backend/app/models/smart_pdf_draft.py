"""Page-grounded Teacher-only PDF extraction sessions. Never joined to student views."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.sql import func
from app.db.database import Base


class SmartPdfDraft(Base):
    __tablename__ = "smart_pdf_drafts"

    id = Column(Integer, primary_key=True)
    material_id = Column(Integer, ForeignKey("textbook_materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    page_spec = Column(String(500), nullable=False)
    selected_pages = Column(JSON, nullable=False)  # 1-based original PDF page numbers
    page_results = Column(JSON, nullable=False, default=dict)  # {"17": {"data": ..., "reviewed": bool, "model": ...}}
    group_links = Column(JSON, nullable=False, default=dict)  # {"17": lesson_id}; metadata only, NO lesson write
    status = Column(String(30), nullable=False, default="draft")
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
