"""V11: preview/review/apply already-approved SmartPDF pages to one lesson.

Never calls AI. Never silently overwrites, resets progress, or publishes.
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.course import Course
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.lesson_content import LessonSection, LessonSectionLine, VocabularyExample, GrammarExample
from app.models.lesson_proper_noun import LessonProperNoun
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.listening import UserListeningResult
from app.models.quiz_history import QuizAttempt
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import UserLessonSectionProgress
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.vocabulary import Vocabulary

from app.services.smart_pdf_extractor import group_extracted_pages
from app.services.smart_pdf_student_reset import snapshot_student_lesson  # V13_PROGRESS_RESET
from app.services.smart_pdf_lesson_texts import merge_lesson_texts  # V14_LESSON_TEXT_UNIFIED

# Exercises extracted from scans lack machine-grade options and correct-answer
# identifiers; V11 intentionally never converts a free-text answer into a quiz.
SECTION_LABELS = {
    "vocabulary": "Từ vựng", "proper_nouns": "Danh từ riêng",
    "lesson_texts": "Bài khóa (hội thoại)",
    "grammar_points": "Ngữ pháp", "exercises": "Trắc nghiệm (Teacher)",
}
SECTION_KEYS = tuple(SECTION_LABELS)
_CJK = re.compile(r"[\u3400-\u9fff]")


def text(value: Any, max_len: int = 10000) -> str:
    return value.strip()[:max_len] if isinstance(value, str) else ""


def fingerprint(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")).hexdigest()


def _row_values(obj, columns: tuple[str, ...]) -> dict:
    return {k: getattr(obj, k) for k in columns}


def content_snapshot(db: Session, lesson: Lesson) -> dict:
    """Exact current lesson content, including source links and student-facing data."""
    lesson_id = lesson.id
    words = db.scalars(select(Vocabulary).where(Vocabulary.lesson_id == lesson_id).order_by(Vocabulary.order_index, Vocabulary.id)).all()
    names = db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id == lesson_id).order_by(LessonProperNoun.order_index, LessonProperNoun.id)).all()
    grammar = db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id == lesson_id).order_by(GrammarPoint.order_index, GrammarPoint.id)).all()
    sections = db.scalars(select(LessonSection).options(selectinload(LessonSection.lines)).where(LessonSection.lesson_id == lesson_id).order_by(LessonSection.order_index, LessonSection.id)).all()
    exercises = db.scalars(select(Exercise).where(Exercise.lesson_id == lesson_id).order_by(Exercise.order_index, Exercise.id)).all()
    word_ids = [w.id for w in words]
    grammar_ids = [g.id for g in grammar]
    word_examples = db.scalars(select(VocabularyExample).where(VocabularyExample.vocabulary_id.in_(word_ids))
        .order_by(VocabularyExample.vocabulary_id, VocabularyExample.order_index)).all() if word_ids else []
    grammar_examples = db.scalars(select(GrammarExample).where(GrammarExample.grammar_point_id.in_(grammar_ids))
        .order_by(GrammarExample.grammar_point_id, GrammarExample.order_index)).all() if grammar_ids else []
    publication = db.scalar(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id == lesson_id))
    pub = None if publication is None else {
        "id": publication.id, "published_by_id": publication.published_by_id,
        "content_sha256": publication.content_sha256, "checklist": publication.checklist,
        "content_counts": publication.content_counts,
        "published_at": publication.published_at.isoformat() if publication.published_at else None,
    }
    return {
        "lesson": {"id": lesson.id, "course_id": lesson.course_id,
                   "title": lesson.title, "objective": lesson.objective,
                   "lesson_number": lesson.lesson_number, "is_published": lesson.is_published},
        "vocabulary": [_row_values(w, ("id", "order_index", "hanzi", "pinyin", "meaning_vi", "word_type", "example_hanzi", "example_pinyin", "example_meaning_vi")) for w in words],
        "proper_nouns": [_row_values(w, ("id", "order_index", "hanzi", "pinyin", "meaning_vi", "source_pdf_page")) for w in names],
        "grammar_points": [_row_values(g, ("id", "order_index", "title", "structure", "explanation_vi", "example_hanzi", "example_pinyin", "example_meaning_vi")) for g in grammar],
        "dialogues": [section_to_dict(s) for s in sections if s.section_type == "dialogue"],
        "readings": [section_to_dict(s) for s in sections if s.section_type == "reading"],
        "other_sections": [section_to_dict(s) for s in sections if s.section_type not in {"dialogue", "reading"}],
        "exercises": [_row_values(e, ("id", "order_index", "exercise_type", "question", "options", "correct_answer", "explanation_vi")) for e in exercises],
        "vocabulary_examples": [_row_values(e, ("id", "vocabulary_id", "order_index", "hanzi", "pinyin", "meaning_vi", "source_type", "source_pdf_page")) for e in word_examples],
        "grammar_examples": [_row_values(e, ("id", "grammar_point_id", "order_index", "hanzi", "pinyin", "meaning_vi", "source_type", "source_pdf_page")) for e in grammar_examples],
        "publication": pub,
    }


def section_to_dict(section: LessonSection) -> dict:
    return {"id": section.id, "section_key": section.section_key, "section_type": section.section_type,
            "title": section.title, "order_index": section.order_index,
            "source_type": section.source_type, "source_pdf_page": section.source_pdf_page,
            "lines": [_row_values(ln, ("id", "order_index", "speaker", "hanzi", "pinyin", "meaning_vi", "source_pdf_page")) for ln in section.lines]}


def student_usage(db: Session, lesson_id: int) -> dict[str, int]:
    counts = {
        "lesson_progress": db.scalar(select(func.count(UserLessonProgress.id)).where(UserLessonProgress.lesson_id == lesson_id)) or 0,
        "section_progress": db.scalar(select(func.count(UserLessonSectionProgress.id)).where(UserLessonSectionProgress.lesson_id == lesson_id)) or 0,
        "quiz_attempts": db.scalar(select(func.count(QuizAttempt.id)).where(QuizAttempt.lesson_id == lesson_id)) or 0,
        "listening_results": db.scalar(select(func.count(UserListeningResult.id)).where(UserListeningResult.lesson_id == lesson_id)) or 0,
        "vocabulary_reviews": db.scalar(select(func.count(UserVocabularyReview.id)).join(Vocabulary, UserVocabularyReview.vocabulary_id == Vocabulary.id).where(Vocabulary.lesson_id == lesson_id)) or 0,
    }
    return counts


def find_reviewed_linked_group(job, first_page: int, lesson_id: int) -> dict:
    groups = group_extracted_pages(job.selected_pages, job.page_results or {})
    group = next((g for g in groups if g["first_page"] == first_page), None)
    if not group:
        raise ValueError("Nhóm trang đã thay đổi. Kiểm tra và liên kết lại bản nháp.")
    if group["is_frontmatter"] or not group["reviewed"]:
        raise ValueError("Chỉ áp dụng nhóm trang thuộc bài học đã được Teacher đối chiếu đầy đủ.")
    linked = (job.group_links or {}).get(str(first_page))
    if linked is None or int(linked) != lesson_id:
        raise ValueError("Nhóm chưa liên kết với bài này. Hãy bấm 'Lưu liên kết nháp' trước.")
    if any(str(page) not in (job.page_results or {}) for page in group["pages"]):
        raise ValueError("Chưa trích xuất đủ các trang của nhóm.")
    return group


def _item_hanzi(item: dict, idx: int, name: str) -> list[str]:
    errors = []
    hanzi, pinyin, vi = (text(item.get(k), m) for k, m in (("hanzi", 100), ("pinyin", 200), ("meaning_vi", 255)))
    if not hanzi or not _CJK.search(hanzi): errors.append(f"{name} #{idx}: thiếu chữ Hán.")
    if not pinyin or _CJK.search(pinyin): errors.append(f"{name} #{idx}: thiếu/sai Pinyin.")
    if not vi: errors.append(f"{name} #{idx}: thiếu nghĩa tiếng Việt.")
    return errors


def proposed_content(job, group: dict) -> tuple[dict, dict[str, list[str]], list[str]]:
    result = {key: [] for key in SECTION_KEYS}
    errors = {key: [] for key in SECTION_KEYS}
    warnings: list[str] = []
    for page in group["pages"]:
        data = job.page_results[str(page)]["data"]
        warnings.extend(f"Trang {page}: {w}" for w in (data.get("warnings") or []) if isinstance(w, str))
        for w in data.get("vocabularies") or []:
            if not isinstance(w, dict):
                errors["vocabulary"].append(f"Trang {page}: mục từ không đúng cấu trúc.")
                continue
            category = w.get("category", "vocabulary")
            if category == "supplement":
                warnings.append(f"Trang {page}: từ bổ sung không được đưa vào danh mục từ HSK chính thức.")
                continue
            target = "proper_nouns" if category == "proper_noun" else "vocabulary"
            item = {"hanzi": text(w.get("hanzi"), 100), "pinyin": text(w.get("pinyin"), 200),
                    "meaning_vi": text(w.get("meaning_vi"), 255), "source_pdf_page": page}
            result[target].append(item)
            errors[target].extend(_item_hanzi(item, len(result[target]), target))
        # V14: '课文' may be a multi-speaker conversation. Legacy Gemini drafts
        # place it in 'dialogues' OR 'readings'; both belong to ONE Teacher section.
        for section_type in ("dialogues", "readings"):
            for section in data.get(section_type) or []:
                if not isinstance(section, dict):
                    errors["lesson_texts"].append(f"Trang {page}: bài khóa không đúng cấu trúc.")
                    continue
                item = {"title": text(section.get("title"), 200), "source_pdf_page": page,
                        "source_section_type": "dialogue" if section_type == "dialogues" else "reading", "lines": []}
                lines = section.get("lines") or []
                if not isinstance(lines, list) or not lines:
                    errors["lesson_texts"].append(f"Trang {page}: bài khóa không có dòng nội dung.")
                else:
                    for line in lines:
                        if not isinstance(line, dict):
                            errors["lesson_texts"].append(f"Trang {page}: dòng bài khóa không đúng định dạng.")
                            continue
                        item["lines"].append({"speaker": text(line.get("speaker"), 100),
                            "hanzi": text(line.get("hanzi"), 1500), "pinyin": text(line.get("pinyin"), 2000),
                            "meaning_vi": text(line.get("meaning_vi"), 2500), "source_pdf_page": page})
                result["lesson_texts"].append(item)
        for grammar in data.get("grammar_points") or []:
            if not isinstance(grammar, dict):
                errors["grammar_points"].append(f"Trang {page}: ngữ pháp không đúng cấu trúc.")
                continue
            item = {"title": text(grammar.get("title"), 200), "structure": text(grammar.get("structure"), 255),
                    "explanation_vi": text(grammar.get("explanation_vi"), 2500), "source_pdf_page": page}
            result["grammar_points"].append(item)
            if not item["title"] or not item["explanation_vi"]:
                errors["grammar_points"].append(f"Trang {page}: ngữ pháp thiếu tiêu đề/giải thích.")
        # Only Teacher-authored options/answer are importable. Raw OCR exercise
        # questions remain available as source text and cannot become quizzes.
        for qidx, question in enumerate(job.page_results[str(page)].get("teacher_quiz") or [], start=1):
            if not isinstance(question, dict):
                errors["exercises"].append(f"Trang {page}, câu {qidx}: dữ liệu trắc nghiệm sai dạng.")
                continue
            options = question.get("options")
            options = [str(v).strip() for v in options] if isinstance(options, list) else []
            answer = text(question.get("correct_answer"), 255)
            item = {"question": text(question.get("question"), 2500),
                    "options": options, "correct_answer": answer,
                    "explanation_vi": text(question.get("explanation_vi"), 2500),
                    "source_pdf_page": page}
            result["exercises"].append(item)
            if not item["question"] or len(options) != 4 or any(not op for op in options) or len(set(options)) != 4 or answer not in options:
                errors["exercises"].append(f"Trang {page}, câu {qidx}: chưa đủ đề, 4 lựa chọn khác nhau và đáp án đúng.")
        if data.get("exercises"):
            warnings.append(f"Trang {page}: {len(data['exercises'])} câu gốc từ PDF không tự thành trắc nghiệm; chỉ phần Teacher biên tập đủ điều kiện mới được áp dụng.")
        if data.get("other_text"):
            warnings.append(f"Trang {page}: phần 'other_text' được giữ trong bản nháp, chưa nhập vào bài.")
    result["lesson_texts"], dupe_notes = merge_lesson_texts(result["lesson_texts"])
    warnings.extend(dupe_notes)
    for item in result["lesson_texts"]:
        for idx, line in enumerate(item["lines"], start=1):
            errors["lesson_texts"].extend(_item_hanzi(line, idx, f"Bài khóa trang {item['source_pdf_page']}"))
    for target in ("vocabulary", "proper_nouns"):
        seen = set()
        for item in result[target]:
            key = (item["hanzi"], item["pinyin"])
            if key in seen:
                errors[target].append(f"Từ '{item['hanzi']}' bị lặp giữa các trang; Teacher cần xử lý trong JSON nháp.")
            seen.add(key)
    return result, errors, warnings


def preview(db: Session, job, lesson: Lesson, group: dict) -> dict:
    course = db.get(Course, lesson.course_id)
    old = content_snapshot(db, lesson)
    new, errors, warnings = proposed_content(job, group)
    usage = student_usage(db, lesson.id)
    student_snapshot = snapshot_student_lesson(db, lesson.id)
    blockers = []
    if course is None:
        blockers.append("Không tìm thấy khóa học của bài học này.")
    # V13: learner history requires a separate explicit confirmation, not a silent block.
    requires_student_reset = any(usage.values())
    # Present BOTH legacy DB section types together; no DB migration.
    existing = {k: (old["dialogues"] + old["readings"] if k == "lesson_texts" else old[k]) for k in SECTION_KEYS}
    sections = [{"key": k, "label": v, "old_count": len(existing[k]), "new_count": len(new[k]),
                 "can_select": bool(new[k]) and not bool(errors[k]), "errors": errors[k],
                 "old_preview": [summary_item(x) for x in existing[k][:100]],
                 "new_preview": [summary_item(x) for x in new[k][:100]]} for k, v in SECTION_LABELS.items()]
    draft_source = {str(p): job.page_results[str(p)] for p in group["pages"]}
    token = fingerprint({"old": old, "source": draft_source, "links": job.group_links,
                         "group": group, "usage": usage, "student_snapshot": student_snapshot, "course": course.code if course else None})
    return {
        "lesson_id": lesson.id, "lesson_title": lesson.title,
        "is_published": bool(lesson.is_published), "course_code": course.code if course else None,
        "pages": group["pages"], "first_page": group["first_page"],
        "preview_token": token, "blockers": blockers, "student_usage": usage,
        "requires_student_reset": requires_student_reset, "reset_confirmation_text": f"DAT LAI BAI {lesson.id}",
        "sections": sections, "warnings": warnings,
        "exercise_count": sum(len(job.page_results[str(p)]["data"].get("exercises") or []) for p in group["pages"]),
        "require_republish": bool(lesson.is_published),
    }


def summary_item(item: dict) -> str:
    prefix = (f"Trang {item['source_pdf_page']}: " if item.get("source_pdf_page") else "")
    if "hanzi" in item:
        return prefix + item["hanzi"] + " · " + item.get("pinyin", "") + " · " + item.get("meaning_vi", "")
    if "lines" in item:
        return prefix + (item.get("title") or "Đoạn văn") + " — " + (item["lines"][0]["hanzi"] if item["lines"] else "(trống)")
    return prefix + (item.get("title") or item.get("question") or "(trống)")


def apply_sections(db: Session, lesson: Lesson, data: dict, chosen: list[str]) -> None:
    """Deletes/replaces selected sections only. Caller owns the transaction."""
    lid = lesson.id
    for key in chosen:
        if key == "vocabulary":
            for obj in db.scalars(select(Vocabulary).where(Vocabulary.lesson_id == lid)).all():
                db.delete(obj)
        elif key == "proper_nouns":
            for obj in db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id == lid)).all():
                db.delete(obj)
        elif key == "grammar_points":
            for obj in db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id == lid)).all():
                db.delete(obj)
        elif key == "exercises":
            for obj in db.scalars(select(Exercise).where(Exercise.lesson_id == lid)).all():
                db.delete(obj)
        elif key == "lesson_texts":
            # One selection replaces BOTH legacy section types, preventing
            # duplicate copies of the same '课文' in the official lesson.
            for obj in db.scalars(select(LessonSection).where(
                LessonSection.lesson_id == lid,
                LessonSection.section_type.in_(("dialogue", "reading")))).all():
                db.delete(obj)
    db.flush()  # Release unique order_index/section_key values before inserting.
    for key in chosen:
        for index, item in enumerate(data[key], start=1):
            if key == "vocabulary":
                db.add(Vocabulary(lesson_id=lid, hanzi=item["hanzi"], pinyin=item["pinyin"],
                                  meaning_vi=item["meaning_vi"], order_index=index))
            elif key == "proper_nouns":
                db.add(LessonProperNoun(lesson_id=lid, hanzi=item["hanzi"], pinyin=item["pinyin"],
                                        meaning_vi=item["meaning_vi"], source_pdf_page=item["source_pdf_page"], order_index=index))
            elif key == "exercises":
                db.add(Exercise(lesson_id=lid, exercise_type="multiple_choice", question=item["question"],
                                options=item["options"], correct_answer=item["correct_answer"],
                                explanation_vi=item["explanation_vi"] or None, order_index=index))
            elif key == "grammar_points":
                db.add(GrammarPoint(lesson_id=lid, title=item["title"], structure=item["structure"] or None,
                                    explanation_vi=item["explanation_vi"], order_index=index))
            else:
                source_type = item.get("source_section_type")
                if source_type not in ("dialogue", "reading"):
                    raise ValueError("Bài khóa thiếu loại nguồn hợp lệ; phải xem trước lại.")
                # One shared lesson-text sequence; retain the original subtype
                # for legacy student endpoints and section rendering.
                section = LessonSection(lesson_id=lid, section_key=f"smartpdf_v11_{source_type}_{index}",
                     section_type=source_type, title=item["title"] or f"{source_type} {index}",
                     order_index=index, source_type="textbook", source_pdf_page=item["source_pdf_page"])
                section.lines = [LessonSectionLine(speaker=line["speaker"] or None, hanzi=line["hanzi"],
                     pinyin=line["pinyin"], meaning_vi=line["meaning_vi"], order_index=i,
                     source_pdf_page=line["source_pdf_page"])
                     for i, line in enumerate(item["lines"], start=1)]
                db.add(section)
    db.flush()
