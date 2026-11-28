"""Audit trail for explicit Teacher activation of a topic course."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.sql import func
from app.db.database import Base


class TopicCourseActivationAudit(Base):
    __tablename__ = 'topic_course_activation_audits'

    id = Column(Integer, primary_key=True)
    course_id = Column(Integer, ForeignKey('courses.id', ondelete='RESTRICT'), nullable=False, index=True)
    activated_by_id = Column(Integer, ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    published_count = Column(Integer, nullable=False)
    confirmation = Column(String(70), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
