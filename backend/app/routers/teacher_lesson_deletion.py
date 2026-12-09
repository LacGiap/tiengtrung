"""V8 Teacher reset/delete: preview, explicit consent, one transaction, lesson archive.

Only legacy courses may have learner progress reset. Editorial HSK1 and the new
specialist topic courses refuse any deletion that would discard learner progress.
No student accounts or progress from other lessons are modified.
"""
import hashlib
import json
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.permissions import require_teacher
from app.db.database import get_db
from app.models.course import Course
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.lesson_content import GrammarExample, LessonSection, LessonSectionLine, VocabularyExample
from app.models.lesson_deletion_archive import LessonDeletionArchive
from app.models.lesson_proper_noun import LessonProperNoun
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.listening import ListeningExercise, UserListeningResult
from app.models.quiz_history import QuizAttempt, QuizAttemptAnswer
from app.models.textbook_draft_import import TextbookDraftImport
from app.models.textbook_extraction_draft import TextbookExtractionDraft
from app.models.user import User
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import UserLessonSectionProgress
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.vocabulary import Vocabulary

router = APIRouter(prefix="/teacher", tags=["Giáo viên — Dọn giáo trình cũ V8"])


def _is_editorial(course: Course | None) -> bool:
    if not course or not course.code:
        return False
    code = course.code.upper()
    return code not in {"HSK1", "HSK1_NEW_3_0"}


class ConfirmLessonDeletion(BaseModel):
    review_token: str = Field(pattern=r"^[0-9a-f]{64}$")
    confirmation: str = Field(min_length=5, max_length=60)
    reset_student_progress: bool = False


class ConfirmLegacyCourseReset(BaseModel):
    review_token: str = Field(pattern=r"^[0-9a-f]{64}$")
    confirmation: str = Field(min_length=6, max_length=60)
    reset_student_progress: bool = False


def _get_lesson(db: Session, lesson_id: int, lock: bool = False):
    stmt = select(Lesson).where(Lesson.id == lesson_id)
    if lock:
        stmt = stmt.with_for_update()
    lesson = db.scalar(stmt)
    if lesson is None:
        raise HTTPException(404, "Không tìm thấy bài học; có thể đã xóa.")
    return lesson


def _records(db: Session, model, condition):
    return list(db.scalars(select(model).where(condition).order_by(model.id)).all())


def _snapshot_row(obj):
    result = {}
    for attr in inspect(obj).mapper.column_attrs:
        v = getattr(obj, attr.key)
        result[attr.key] = v.isoformat() if isinstance(v, (datetime, date)) else v
    return result


def _collect(db: Session, lesson: Lesson):
    vocabs = _records(db, Vocabulary, Vocabulary.lesson_id == lesson.id)
    grams = _records(db, GrammarPoint, GrammarPoint.lesson_id == lesson.id)
    exercises = _records(db, Exercise, Exercise.lesson_id == lesson.id)
    sections = _records(db, LessonSection, LessonSection.lesson_id == lesson.id)
    sources = _records(db, TextbookExtractionDraft, TextbookExtractionDraft.lesson_id == lesson.id)
    imported = _records(db, TextbookDraftImport, TextbookDraftImport.lesson_id == lesson.id)
    audits = _records(db, LessonPublicationAudit, LessonPublicationAudit.lesson_id == lesson.id)
    vocab_ids = [v.id for v in vocabs]
    grammar_ids = [g.id for g in grams]
    exercise_ids = [e.id for e in exercises]
    section_ids = [s.id for s in sections]
    attempts = _records(db, QuizAttempt, QuizAttempt.lesson_id == lesson.id)
    attempt_ids = [a.id for a in attempts]

    student = {
        "tiến độ bài học": _records(db, UserLessonProgress, UserLessonProgress.lesson_id == lesson.id),
        "tiến độ phần học": _records(db, UserLessonSectionProgress, UserLessonSectionProgress.lesson_id == lesson.id),
        "lượt kiểm tra": attempts,
        "câu trả lời thuộc lượt kiểm tra": _records(db, QuizAttemptAnswer, QuizAttemptAnswer.attempt_id.in_(attempt_ids)) if attempt_ids else [],
        "kết quả nghe": _records(db, UserListeningResult, UserListeningResult.lesson_id == lesson.id),
        "lịch sử ôn từ": _records(db, UserVocabularyReview, UserVocabularyReview.vocabulary_id.in_(vocab_ids)) if vocab_ids else [],
    }
    # Answers from attempts in other lessons may point at exercises in this
    # lesson (bad historical data). Do not erase the foreign attempt: FK SET NULL.
    external_answer_refs = _records(
        db, QuizAttemptAnswer,
        (QuizAttemptAnswer.exercise_id.in_(exercise_ids))
        & (~QuizAttemptAnswer.attempt_id.in_(attempt_ids)),
    ) if exercise_ids else []
    tables = {
        "lessons": [lesson],
        "vocabularies": vocabs,
        "vocabulary_examples": _records(db, VocabularyExample, VocabularyExample.vocabulary_id.in_(vocab_ids)) if vocab_ids else [],
        "grammar_points": grams,
        "grammar_examples": _records(db, GrammarExample, GrammarExample.grammar_point_id.in_(grammar_ids)) if grammar_ids else [],
        "exercises": exercises,
        "lesson_sections": sections,
        "lesson_section_lines": _records(db, LessonSectionLine, LessonSectionLine.section_id.in_(section_ids)) if section_ids else [],
        "lesson_proper_nouns": _records(db, LessonProperNoun, LessonProperNoun.lesson_id == lesson.id),
        "listening_exercises": _records(db, ListeningExercise, ListeningExercise.lesson_id == lesson.id),
        "textbook_extraction_drafts": sources,
        "textbook_draft_imports": imported,
        "lesson_publication_audits": audits,
    }
    return student, tables, external_answer_refs


def _report(db: Session, lesson: Lesson):
    student, tables, external_refs = _collect(db, lesson)
    course = db.get(Course, lesson.course_id)
    counts = {k: len(rows) for k, rows in student.items()}
    has_learning_data = any(counts.values())
    # Guard against destroying user history in imported editorial courses,
    # even if somebody calls this route directly without the UI.
    allow_reset = not _is_editorial(course)
    can_delete = not has_learning_data
    summary = {
        "lesson_id": lesson.id,
        "lesson_number": lesson.lesson_number,
        "title": lesson.title,
        "course_title": course.title if course else f"Khóa #{lesson.course_id}",
        "is_published": bool(lesson.is_published),
        "has_pdf_history": bool(tables["textbook_extraction_drafts"] or tables["textbook_draft_imports"]),
        "has_publication_audit": bool(tables["lesson_publication_audits"]),
        "student_record_counts": counts,
        "blockers": [f"Có {n} bản ghi {k}" for k, n in counts.items() if n > 0],
        "can_delete": can_delete,
        "can_reset_and_delete": bool(has_learning_data and allow_reset),
        "has_learning_data": has_learning_data,
        "is_editorial": not allow_reset,
        "external_answer_references": len(external_refs),
        "preservation_note": (
            "Lưu bản sao bài, lịch sử trích xuất/kiểm duyệt và (nếu chọn đặt lại) "
            "dữ liệu học tập liên quan vào nhật ký nội bộ. Tài khoản học viên và "
            "kết quả của bài khác không bị xóa. Chỉ khôi phục bằng bản sao lưu database."
        ),
    }
    token_body = {
        "lesson": _snapshot_row(lesson),
        "records": {k: [_snapshot_row(row) for row in rows] for k, rows in tables.items()},
        "student": {k: [_snapshot_row(row) for row in rows] for k, rows in student.items()},
        "external_answer_refs": [_snapshot_row(row) for row in external_refs],
    }
    summary["review_token"] = hashlib.sha256(json.dumps(token_body, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()
    return summary, tables, student


def _delete_one(db: Session, lesson: Lesson, report, tables, student, actor_id: int, reset_students: bool):
    if report["has_learning_data"] and not reset_students:
        raise HTTPException(409, "Bài có tiến độ học viên. Phải xác nhận đặt lại dữ liệu của bài này.")
    if report["has_learning_data"] and not report["can_reset_and_delete"]:
        raise HTTPException(409, "Không cho phép đặt lại dữ liệu học viên trong khóa HSK1/chủ đề mới.")

    snapshot = {name: [_snapshot_row(row) for row in rows] for name, rows in tables.items()}
    if reset_students:
        # This is an audit/recovery snapshot, NOT a student account deletion.
        snapshot["student_progress_before_reset"] = {name: [_snapshot_row(row) for row in rows] for name, rows in student.items()}
    serialized = json.dumps(snapshot, sort_keys=True, ensure_ascii=False, default=str)
    archive = LessonDeletionArchive(
        original_lesson_id=lesson.id,
        course_id=lesson.course_id,
        title=lesson.title,
        deleted_by_id=actor_id,
        was_published=bool(lesson.is_published),
        had_pdf_records=report["has_pdf_history"],
        content_sha256=hashlib.sha256(serialized.encode()).hexdigest(),
        snapshot=json.loads(serialized),
    )
    db.add(archive)
    db.flush()

    # Delete narrowly scoped history BEFORE the lesson to satisfy FKs.
    # Do not touch users, courses, profiles, or history from other lessons.
    lesson_id = lesson.id
    if reset_students:
        attempt_ids = [x.id for x in student["lượt kiểm tra"]]
        if attempt_ids:
            db.execute(delete(QuizAttemptAnswer).where(QuizAttemptAnswer.attempt_id.in_(attempt_ids)))
        vocab_ids = [x.id for x in tables["vocabularies"]]
        if vocab_ids:
            db.execute(delete(UserVocabularyReview).where(UserVocabularyReview.vocabulary_id.in_(vocab_ids)))
        db.execute(delete(QuizAttempt).where(QuizAttempt.lesson_id == lesson_id))
        db.execute(delete(UserListeningResult).where(UserListeningResult.lesson_id == lesson_id))
        db.execute(delete(UserLessonSectionProgress).where(UserLessonSectionProgress.lesson_id == lesson_id))
        db.execute(delete(UserLessonProgress).where(UserLessonProgress.lesson_id == lesson_id))
    db.execute(delete(TextbookDraftImport).where(TextbookDraftImport.lesson_id == lesson_id))
    db.execute(delete(TextbookExtractionDraft).where(TextbookExtractionDraft.lesson_id == lesson_id))
    db.execute(delete(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id == lesson_id))
    db.execute(delete(Lesson).where(Lesson.id == lesson_id))
    return archive


@router.get("/lessons/{lesson_id}/deletion-review")
def deletion_review(lesson_id: int, current_user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    return _report(db, _get_lesson(db, lesson_id))[0]


@router.post("/lessons/{lesson_id}/delete-reviewed")
def delete_reviewed_lesson(lesson_id: int, payload: ConfirmLessonDeletion,
                           current_user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    try:
        lesson = _get_lesson(db, lesson_id, lock=True)
        report, tables, student = _report(db, lesson)
        if payload.review_token != report["review_token"]:
            raise HTTPException(409, "Dữ liệu đã thay đổi. Kiểm tra lại trước khi xóa.")
        if payload.confirmation != f"XOA {lesson.id}":
            raise HTTPException(400, "Xác nhận xóa không hợp lệ.")
        archive = _delete_one(db, lesson, report, tables, student, current_user.id, payload.reset_student_progress)
        db.commit()
        return {"message": f"Đã xóa Bài {lesson.lesson_number}: {lesson.title}. Đã lưu nhật ký #{archive.id}.",
                "deleted_id": lesson.id, "archive_id": archive.id, "student_history_reset": payload.reset_student_progress}
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Còn liên kết dữ liệu chưa được xử lý. Không xóa bài; toàn bộ thao tác đã hoàn tác.") from exc
    except Exception:
        db.rollback()
        raise


def _get_legacy_course(db: Session, course_id: int, lock: bool = False) -> Course:
    stmt = select(Course).where(Course.id == course_id)
    if lock:
        stmt = stmt.with_for_update()
    course = db.scalar(stmt)
    if not course:
        raise HTTPException(404, "Không tìm thấy khóa học.")
    if _is_editorial(course):
        raise HTTPException(409, "Không hỗ trợ dọn hàng loạt khóa HSK1 tự biên soạn hoặc chủ đề mới.")
    return course


def _course_review(db: Session, course: Course, lock: bool = False):
    stmt = select(Lesson).where(Lesson.course_id == course.id).order_by(Lesson.id)
    if lock:
        stmt = stmt.with_for_update()
    lessons = list(db.scalars(stmt).all())
    reports = [_report(db, lesson)[0] for lesson in lessons]
    # Do not allow empty deletion as an apparent success.
    if not reports:
        raise HTTPException(409, "Khóa học này không có bài để dọn.")
    token_data = {"course": _snapshot_row(course), "lessons": [(r["lesson_id"], r["review_token"]) for r in reports]}
    token = hashlib.sha256(json.dumps(token_data, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()
    counts = {}
    for report in reports:
        for label, count in report["student_record_counts"].items():
            counts[label] = counts.get(label, 0) + count
    return {
        "course_id": course.id, "course_code": course.code, "course_title": course.title,
        "lessons": [{"id": r["lesson_id"], "number": r["lesson_number"], "title": r["title"], "has_learning_data": r["has_learning_data"]} for r in reports],
        "lesson_count": len(reports), "student_record_counts": counts,
        "has_learning_data": any(counts.values()), "review_token": token,
        "preservation_note": "Chỉ xóa bài trong đúng khóa đã chọn. Giữ nguyên HSK1 tự biên soạn, các khóa chủ đề mới và tài khoản học viên.",
    }


@router.get("/courses/{course_id}/legacy-reset-review")
def legacy_reset_review(course_id: int, current_user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    return _course_review(db, _get_legacy_course(db, course_id))


@router.post("/courses/{course_id}/legacy-reset")
def reset_legacy_course(course_id: int, payload: ConfirmLegacyCourseReset,
                        current_user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    try:
        course = _get_legacy_course(db, course_id, lock=True)
        review = _course_review(db, course, lock=True)
        if review["review_token"] != payload.review_token:
            raise HTTPException(409, "Khóa học đã thay đổi. Hãy kiểm tra lại trước khi dọn.")
        if payload.confirmation != f"XOA KHOA {course.id}":
            raise HTTPException(400, f"Nhập chính xác XOA KHOA {course.id} để xác nhận.")
        if review["has_learning_data"] and not payload.reset_student_progress:
            raise HTTPException(409, "Khóa có dữ liệu học viên. Phải chọn đặt lại tiến độ của khóa này.")
        ids, archived = [], []
        for item in review["lessons"]:
            lesson = _get_lesson(db, item["id"], lock=True)
            report, tables, student = _report(db, lesson)
            archive = _delete_one(db, lesson, report, tables, student, current_user.id, payload.reset_student_progress)
            ids.append(lesson.id)
            archived.append(archive.id)
        # Keep the course row for audit, but hide empty retired course from student catalog.
        course.is_active = False
        db.commit()
        return {"message": f"Đã xóa {len(ids)} bài thuộc khóa “{course.title}”. Các khóa khác được giữ nguyên.",
                "deleted_ids": ids, "archive_ids": archived,
                "student_history_reset": payload.reset_student_progress}
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Không thể dọn khóa do còn liên kết dữ liệu. Đã hoàn tác tất cả.") from exc
    except Exception:
        db.rollback()
        raise
