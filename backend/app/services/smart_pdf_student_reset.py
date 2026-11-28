"""V13: reset progress for exactly one lesson, only inside a reviewed apply transaction.

Never call commit here. This module is used after preview token + explicit Teacher
consent are validated by teacher_smart_pdf_apply; caller archives the returned
snapshot in SmartPdfApplyAudit.source_snapshot in the SAME DB transaction.
"""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import delete, inspect, select
from sqlalchemy.orm import Session

from app.models.lesson import Lesson
from app.models.quiz_history import QuizAttempt, QuizAttemptAnswer
from app.models.listening import UserListeningResult
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import UserLessonSectionProgress
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.vocabulary import Vocabulary


def _serialize(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (dict, list, str, int, bool)) or value is None:
        return value
    return str(value)


def _row(record):
    return {attr.key: _serialize(getattr(record, attr.key)) for attr in inspect(record).mapper.column_attrs}


def _items(db: Session, model, predicate):
    return list(db.scalars(select(model).where(predicate).order_by(model.id)).all())


def snapshot_student_lesson(db: Session, lesson_id: int) -> dict:
    """Full history snapshot to fingerprint and archive, scoped to lesson_id."""
    vocabs = _items(db, Vocabulary, Vocabulary.lesson_id == lesson_id)
    vocab_ids = [row.id for row in vocabs]
    attempts = _items(db, QuizAttempt, QuizAttempt.lesson_id == lesson_id)
    attempt_ids = [row.id for row in attempts]
    data = {
        "lesson_progress": _items(db, UserLessonProgress, UserLessonProgress.lesson_id == lesson_id),
        "section_progress": _items(db, UserLessonSectionProgress, UserLessonSectionProgress.lesson_id == lesson_id),
        "quiz_attempts": attempts,
        "quiz_answers": _items(db, QuizAttemptAnswer, QuizAttemptAnswer.attempt_id.in_(attempt_ids)) if attempt_ids else [],
        "listening_results": _items(db, UserListeningResult, UserListeningResult.lesson_id == lesson_id),
        "vocabulary_reviews": _items(db, UserVocabularyReview, UserVocabularyReview.vocabulary_id.in_(vocab_ids)) if vocab_ids else [],
    }
    return {key: [_row(item) for item in rows] for key, rows in data.items()}


def reset_student_lesson(db: Session, lesson_id: int) -> None:
    """Delete learner history in ONE lesson; never delete any learner, course or lesson.

    All changes are uncommitted; error or apply failure must roll back everything.
    """
    # Ensure the parent still exists in this transaction (router locks Lesson).
    if db.get(Lesson, lesson_id) is None:
        raise ValueError("Bài học không tồn tại; không thể đặt lại tiến độ.")
    attempts = list(db.scalars(select(QuizAttempt.id).where(QuizAttempt.lesson_id == lesson_id)))
    vocab_ids = list(db.scalars(select(Vocabulary.id).where(Vocabulary.lesson_id == lesson_id)))
    if attempts:
        db.execute(delete(QuizAttemptAnswer).where(QuizAttemptAnswer.attempt_id.in_(attempts)))
    if vocab_ids:
        db.execute(delete(UserVocabularyReview).where(UserVocabularyReview.vocabulary_id.in_(vocab_ids)))
    db.execute(delete(QuizAttempt).where(QuizAttempt.lesson_id == lesson_id))
    db.execute(delete(UserListeningResult).where(UserListeningResult.lesson_id == lesson_id))
    db.execute(delete(UserLessonSectionProgress).where(UserLessonSectionProgress.lesson_id == lesson_id))
    db.execute(delete(UserLessonProgress).where(UserLessonProgress.lesson_id == lesson_id))
    db.flush()
