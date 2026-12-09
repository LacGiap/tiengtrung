
from sqlalchemy import (
    Column,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.db.database import Base


class LessonSection(Base):
    __tablename__ = "lesson_sections"

    __table_args__ = (
        UniqueConstraint(
            "lesson_id",
            "section_key",
            name="uq_lesson_sections_lesson_key",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    lesson_id = Column(
        Integer,
        ForeignKey("lessons.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    section_key = Column(String(50), nullable=False)
    section_type = Column(String(30), nullable=False)
    title = Column(String(200), nullable=True)
    order_index = Column(Integer, nullable=False)

    source_type = Column(
        String(20),
        nullable=False,
        default="textbook",
        server_default="textbook",
    )

    source_pdf_page = Column(Integer, nullable=True)
    image_url = Column(Text, nullable=True)

    lines = relationship(
        "LessonSectionLine",
        back_populates="section",
        cascade="all, delete-orphan",
        order_by="LessonSectionLine.order_index",
    )


class LessonSectionLine(Base):
    __tablename__ = "lesson_section_lines"

    __table_args__ = (
        UniqueConstraint(
            "section_id",
            "order_index",
            name="uq_section_line_order",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    section_id = Column(
        Integer,
        ForeignKey("lesson_sections.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    speaker = Column(String(100), nullable=True)

    hanzi = Column(Text, nullable=False)
    pinyin = Column(Text, nullable=False)
    meaning_vi = Column(Text, nullable=False)

    order_index = Column(Integer, nullable=False)

    source_pdf_page = Column(Integer, nullable=True)

    section = relationship(
        "LessonSection",
        back_populates="lines",
    )


class VocabularyExample(Base):
    __tablename__ = "vocabulary_examples"

    __table_args__ = (
        UniqueConstraint(
            "vocabulary_id",
            "order_index",
            name="uq_vocabulary_example_order",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    vocabulary_id = Column(
        Integer,
        ForeignKey("vocabularies.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    hanzi = Column(Text, nullable=False)
    pinyin = Column(Text, nullable=False)
    meaning_vi = Column(Text, nullable=False)

    order_index = Column(Integer, nullable=False)

    source_type = Column(
        String(20),
        nullable=False,
        default="textbook",
        server_default="textbook",
    )

    source_pdf_page = Column(Integer, nullable=True)

    vocabulary = relationship("Vocabulary")


class GrammarExample(Base):
    __tablename__ = "grammar_examples"

    __table_args__ = (
        UniqueConstraint(
            "grammar_point_id",
            "order_index",
            name="uq_grammar_example_order",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    grammar_point_id = Column(
        Integer,
        ForeignKey("grammar_points.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    hanzi = Column(Text, nullable=False)
    pinyin = Column(Text, nullable=False)
    meaning_vi = Column(Text, nullable=False)

    order_index = Column(Integer, nullable=False)

    source_type = Column(
        String(20),
        nullable=False,
        default="textbook",
        server_default="textbook",
    )

    source_pdf_page = Column(Integer, nullable=True)

    grammar_point = relationship("GrammarPoint")
