"""Immutable snapshots of Teacher-approved Smart PDF applications.

No cascade to lessons: audit records must survive a later lesson deletion.
"""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.sql import func
from app.db.database import Base


class SmartPdfApplyAudit(Base):
    __tablename__ = "smart_pdf_apply_audits"

    id = Column(Integer, primary_key=True)
    lesson_id = Column(Integer, nullable=False, index=True)
    material_id = Column(Integer, nullable=False)
    smart_job_id = Column(Integer, nullable=False)
    first_page = Column(Integer, nullable=False)
    pages = Column(JSON, nullable=False)
    selected_sections = Column(JSON, nullable=False)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    old_snapshot = Column(JSON, nullable=False)
    new_snapshot = Column(JSON, nullable=False)
    source_snapshot = Column(JSON, nullable=False)
    previous_publication = Column(JSON, nullable=True)
    before_sha256 = Column(String(64), nullable=False)
    after_sha256 = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
