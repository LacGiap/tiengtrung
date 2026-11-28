"""Teacher V4.2: inspect readiness and explicitly publish a FULL lesson.

Safeguards: no auto-publish, independent student visibility controlled by Course.is_active,
server-side content validation and stale-preview detection. All approvals are audited.
"""
import hashlib
import json
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.db.database import get_db
from app.models.course import Course
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.lesson_content import LessonSection
from app.models.lesson_proper_noun import LessonProperNoun
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.smart_pdf_apply_audit import SmartPdfApplyAudit
from app.models.textbook_draft_import import TextbookDraftImport
from app.models.textbook_material import TextbookMaterial
from app.models.user import User
from app.models.vocabulary import Vocabulary
from app.routers.teacher_materials import require_textbook_teacher
from app.services.editorial_importer import CORE_CODE, TOPIC_CODES

router = APIRouter(prefix="/teacher", tags=["Giáo viên - Xuất bản V4.2"])
_CJK = re.compile(r"[\u3400-\u9fff]")


class PublishRequest(BaseModel):
    review_token: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    confirmed_all_book_pages: bool
    confirmed_hanzi_pinyin_vi: bool
    confirmed_activities: bool
    confirm_publish: bool


def _text(value):
    return value.strip() if isinstance(value, str) else ""


def _hash(value):
    return hashlib.sha256(json.dumps(
        value, sort_keys=True, ensure_ascii=False, separators=(",", ":")
    ).encode("utf-8")).hexdigest()


def _check(checks: list, name: str, label: str, passed: bool, detail: str):
    checks.append({"key": name, "label": label, "ok": bool(passed), "detail": detail})


def _review(db: Session, lesson_id: int, lock: bool = False):
    query = select(Lesson).where(Lesson.id == lesson_id)
    if lock:
        query = query.with_for_update()
    lesson = db.scalar(query)
    if lesson is None:
        raise HTTPException(404, "Không tìm thấy bài học.")
    course = db.get(Course, lesson.course_id)
    if course is None:
        raise HTTPException(409, "Bài học không còn khóa học hợp lệ.")

    words = db.scalars(select(Vocabulary).where(Vocabulary.lesson_id == lesson.id).order_by(Vocabulary.id)).all()
    names = db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id == lesson.id).order_by(LessonProperNoun.id)).all()
    sections = db.scalars(select(LessonSection).options(selectinload(LessonSection.lines))
        .where(LessonSection.lesson_id == lesson.id).order_by(LessonSection.id)).all()
    grammar = db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id == lesson.id).order_by(GrammarPoint.id)).all()
    exercises = db.scalars(select(Exercise).where(Exercise.lesson_id == lesson.id).order_by(Exercise.id)).all()
    materials_count = db.scalar(select(func.count(TextbookMaterial.id)).where(TextbookMaterial.course_id == course.id)) or 0
    imports_count = db.scalar(select(func.count(TextbookDraftImport.id)).where(TextbookDraftImport.lesson_id == lesson.id)) or 0
    previous_audit = db.scalar(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id == lesson.id))
    smart_import_count = db.scalar(select(func.count(SmartPdfApplyAudit.id)).where(SmartPdfApplyAudit.lesson_id == lesson.id)) or 0

    lines = [line for section in sections for line in section.lines]
    dialogue_sections = [section for section in sections if section.section_type == "dialogue"]
    dialogue_lines = [line for section in dialogue_sections for line in section.lines]
    reading_sections = [section for section in sections if section.section_type == "reading"]
    # Only the known V5 editorial course codes qualify for alternate source checks.
    editorial_course = course.code in ({CORE_CODE} | set(TOPIC_CODES.values()))
    editorial_lines = bool(sections) and all(section.source_type == "editorial" for section in sections)
    is_editorial = editorial_course and editorial_lines
    topic_speaking = course.code in set(TOPIC_CODES.values())  # V15: by course type, not source PDF/editorial
    bad_words = [w.id for w in words if not (_CJK.search(_text(w.hanzi)) and _text(w.pinyin)
                  and not _CJK.search(_text(w.pinyin)) and _text(w.meaning_vi))]
    bad_names = [w.id for w in names if not (_CJK.search(_text(w.hanzi)) and _text(w.pinyin)
                  and not _CJK.search(_text(w.pinyin)) and _text(w.meaning_vi))]
    bad_sections = [s.id for s in (dialogue_sections + reading_sections) if not s.lines or any(
        not (_CJK.search(_text(line.hanzi)) and _text(line.pinyin)
             and not _CJK.search(_text(line.pinyin)) and _text(line.meaning_vi)) for line in s.lines
    )]
    bad_grammar = [g.id for g in grammar if not _text(g.title) or not _text(g.explanation_vi)]
    bad_exercises = [e.id for e in exercises if not (
        _text(e.question) and isinstance(e.options, list) and len(e.options) >= 2
        and all(isinstance(o, str) and o.strip() for o in e.options)
        and _text(e.correct_answer) in e.options
    )]

    all_text_sections = dialogue_sections + reading_sections
    all_text_lines = [line for section in all_text_sections for line in section.lines]
    has_manual_or_editorial = bool(words or all_text_lines or exercises or grammar)

    checks = []
    _check(checks, "draft", "Bài chưa xuất bản", not lesson.is_published and previous_audit is None,
        "Bài đã xuất bản không được sửa và xuất bản lại trực tiếp." if lesson.is_published else "Bài đang ở trạng thái nháp.")
    _check(checks, "title", "Tên bài và mục tiêu học tập", bool(_text(lesson.title)),
        "Đã có tiêu đề bài học hợp lệ." if _text(lesson.title) else "Teacher phải nhập tên bài học.")
    if smart_import_count:
        _check(checks, "source", "Nguồn PDF được Teacher duyệt qua Smart PDF", True,
            f"Có {smart_import_count} lần áp dụng nháp đã duyệt, lưu bằng chứng nguồn trong nhật ký V11.")
        _check(checks, "approved_import", "Đã áp dụng học liệu từ PDF và kiểm duyệt", True,
            "Dữ liệu đã được Teacher đối chiếu, áp dụng có lưu nội dung cũ.")
    elif is_editorial or has_manual_or_editorial:
        _check(checks, "source", "Bài tự biên soạn / chỉnh sửa bởi Teacher", True,
            "Teacher trực tiếp biên soạn hoặc trích xuất học liệu và chịu trách nhiệm xác nhận nội dung.")
        _check(checks, "approved_import", "Học liệu đã lưu vào database", has_manual_or_editorial,
            "Đã lưu học liệu của bài học vào hệ thống.")
    else:
        _check(checks, "source", "Giáo trình PDF đã được tải lên hoặc đã nhập từ PDF gốc được Teacher duyệt", (materials_count > 0 or imports_count > 0),
            f"Khóa học có {materials_count} tài liệu nguồn.")
        _check(checks, "approved_import", "Đã có nội dung được Teacher kiểm duyệt và nhập", imports_count > 0,
            f"Có {imports_count} lượt nhập bản nháp đã được Teacher xác nhận.")
    _check(checks, "vocabulary", "Có từ vựng hợp lệ (đủ Hán/Pinyin/nghĩa)",
        bool(words) and not bad_words,
        f"{len(words)} từ vựng (không giới hạn số lượng cứng), mục thiếu/sai: {len(bad_words)}.")
    _check(checks, "dialogue", "Có bài khóa (hội thoại hoặc bài đọc) hợp lệ",
        bool(all_text_lines) and not bad_sections,
        f"{len(dialogue_sections)} hội thoại, {len(reading_sections)} bài đọc, {len(all_text_lines)} câu/dòng nội dung; phần cần sửa Hán/Pinyin/nghĩa: {len(bad_sections)}.")
    _check(checks, "grammar", "Ngữ pháp hợp lệ (nếu có)", not bad_grammar,
        f"{len(grammar)} điểm ngữ pháp, mục cần sửa: {len(bad_grammar)}.")
    _check(checks, "exercise", "Bài tập và đáp án hợp lệ (nếu có)", not bad_exercises,
        f"{len(exercises)} bài tập, mục thiếu/sai đáp án: {len(bad_exercises)}.")
    _check(checks, "proper_nouns", "Danh từ riêng không thiếu dữ liệu", not bad_names,
        f"{len(names)} danh từ riêng, mục thiếu/sai: {len(bad_names)}.")

    counts = {"vocabulary": len(words), "proper_nouns": len(names),
              "dialogue_sections": len(all_text_sections), "dialogue_lines": len(all_text_lines),
              "grammar_points": len(grammar), "exercises": len(exercises),
              "material_files": materials_count, "approved_draft_imports": imports_count}

    # Include actual persisted content so preview cannot be reused after an edit.
    snapshot = {
        "lesson": [lesson.id, lesson.course_id, lesson.lesson_number, lesson.title, lesson.objective, lesson.is_published],
        "course": [course.id, course.code, course.is_active],
        "words": [[w.id,w.order_index,w.hanzi,w.pinyin,w.meaning_vi] for w in words],
        "names": [[n.id,n.order_index,n.hanzi,n.pinyin,n.meaning_vi,n.source_pdf_page] for n in names],
        "sections": [[s.id,s.section_key,s.section_type,s.title,s.order_index,s.source_pdf_page,
                      [[ln.id,ln.order_index,ln.speaker,ln.hanzi,ln.pinyin,ln.meaning_vi] for ln in s.lines]] for s in sections],
        "grammar": [[g.id,g.order_index,g.title,g.structure,g.explanation_vi] for g in grammar],
        "exercise": [[e.id,e.order_index,e.exercise_type,e.question,e.options,e.correct_answer] for e in exercises],
        "materials": materials_count,
        "imports": imports_count,
        "review_mode": "editorial" if is_editorial else "textbook_pdf",
    }
    return lesson, course, {
        "lesson_id": lesson.id, "course_id": course.id, "course_code": course.code,
        "lesson_title": lesson.title, "lesson_number": lesson.lesson_number,
        "lesson_is_published": bool(lesson.is_published), "course_is_active": bool(course.is_active),
        "review_mode": "editorial" if is_editorial else "textbook_pdf",
        "grammar_required": not topic_speaking,
        "counts": counts, "checks": checks,
        "can_publish": all(c["ok"] for c in checks),
        "review_token": _hash(snapshot),
        "course_notice": ("Khóa học chưa kích hoạt: xuất bản bài không tự bật khóa học; "
                          "Student vẫn chưa thấy khóa học." if not course.is_active else
                          "Khóa học đang hoạt động; Student có thể thấy bài ngay sau khi xuất bản."),
        "publication": ({"published_by_id": previous_audit.published_by_id,
                         "published_at": previous_audit.published_at.isoformat() if previous_audit.published_at else None}
                        if previous_audit else None),
    }


@router.get("/lessons/{lesson_id}/publication-review")
def publication_review(
    lesson_id: int, current_user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db),
):
    return _review(db, lesson_id)[2]


@router.post("/lessons/{lesson_id}/publish")
def publish_lesson(
    lesson_id: int, payload: PublishRequest,
    current_user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db),
):
    if not (payload.confirmed_all_book_pages and payload.confirmed_hanzi_pinyin_vi
            and payload.confirmed_activities and payload.confirm_publish):
        raise HTTPException(400, "Teacher phải xác nhận toàn bộ checklist và đồng ý xuất bản.")
    try:
        lesson, course, review = _review(db, lesson_id, lock=True)
        if payload.review_token != review["review_token"]:
            raise HTTPException(409, "Bài học đã thay đổi. Xem lại checklist trước khi xuất bản.")
        if not review["can_publish"]:
            raise HTTPException(409, "Bài còn mục thiếu hoặc chưa kiểm duyệt; không thể xuất bản.")
        lesson.is_published = True
        db.add(LessonPublicationAudit(
            lesson_id=lesson.id, published_by_id=current_user.id,
            content_sha256=review["review_token"],
            checklist={"all_book_pages": True, "hanzi_pinyin_vi": True,
                       "activities": True, "explicit_publish": True,
                       "source_mode": review["review_mode"]},
            content_counts=review["counts"],
        ))
        db.commit()
        return {
            "status": "published", "lesson_id": lesson.id,
            "lesson_is_published": True,
            "course_is_active": bool(course.is_active),
            "message": "Teacher đã xuất bản bài học. Khóa học không tự kích hoạt.",
        }
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Bài học đã được xuất bản hoặc dữ liệu thay đổi; vui lòng tải lại.") from exc
    except Exception:
        db.rollback()
        raise
