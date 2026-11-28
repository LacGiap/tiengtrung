"""Versioned, user-owned answers to the ChineseLearningAI path questionnaire."""
from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, func
from app.db.database import Base


class UserLearningPath(Base):
    __tablename__ = 'user_learning_paths'
    user_id = Column(Integer, ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    answers = Column(JSON, nullable=False, default=dict)
    occupation = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
