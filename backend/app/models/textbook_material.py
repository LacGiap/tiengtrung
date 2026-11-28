"""Official source textbooks uploaded and owned by the Teacher workflow.

These records are *source documents*, not approved learning content. Uploading
never creates lessons, edits lesson contents, or publishes a course.
"""
from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.sql import func

from app.db.database import Base


class TextbookMaterial(Base):
    __tablename__ = "textbook_materials"
    __table_args__ = (
        UniqueConstraint(
            "course_id", "sha256", name="uq_textbook_materials_course_sha256"
        ),
    )

    id = Column(Integer, primary_key=True)
    course_id = Column(
        Integer,
        ForeignKey("courses.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    uploaded_by_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(40), unique=True, nullable=False)
    sha256 = Column(String(64), nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    page_count = Column(Integer, nullable=False)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
