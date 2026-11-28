"""A pointer to reviewed HSK1 text, without replacing legacy rows or learner history."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, JSON
from sqlalchemy.sql import func
from app.db.database import Base


class Hsk1BookRelease(Base):
    __tablename__ = 'hsk1_book_releases'
    lesson_id = Column(Integer, ForeignKey('lessons.id', ondelete='RESTRICT'), primary_key=True)
    version_id = Column(Integer, ForeignKey('hsk1_book_versions.id', ondelete='RESTRICT'), nullable=True)
    updated_by_id = Column(Integer, ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Hsk1BookReleaseAudit(Base):
    __tablename__ = 'hsk1_book_release_audits'
    id = Column(Integer, primary_key=True)
    lesson_id = Column(Integer, ForeignKey('lessons.id', ondelete='RESTRICT'), nullable=False, index=True)
    action = Column(String(30), nullable=False)
    previous_version_id = Column(Integer, ForeignKey('hsk1_book_versions.id', ondelete='RESTRICT'), nullable=True)
    next_version_id = Column(Integer, ForeignKey('hsk1_book_versions.id', ondelete='RESTRICT'), nullable=True)
    actor_id = Column(Integer, ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    legacy_snapshot_sha256 = Column(String(64), nullable=False)
    note = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
