"""A sealed, reviewed textbook transcription candidate; never student-facing itself."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, JSON, UniqueConstraint
from sqlalchemy.sql import func
from app.db.database import Base


class Hsk1BookVersion(Base):
    __tablename__ = 'hsk1_book_versions'
    __table_args__ = (UniqueConstraint('lesson_id', 'payload_sha256', 'base_snapshot_sha256', name='uq_hsk1_version_lesson_payload_base'),)

    id = Column(Integer, primary_key=True)
    lesson_id = Column(Integer, ForeignKey('lessons.id', ondelete='RESTRICT'), index=True, nullable=False)
    source_pdf_sha256 = Column(String(64), nullable=False)
    payload_sha256 = Column(String(64), nullable=False)
    base_snapshot_sha256 = Column(String(64), nullable=False)
    base_snapshot = Column(JSON, nullable=False)
    proposed_content = Column(JSON, nullable=False)
    status = Column(String(20), nullable=False, default='staged')
    reviewed_by_id = Column(Integer, ForeignKey('users.id', ondelete='RESTRICT'), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
