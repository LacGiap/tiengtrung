"""Safely import editorial HSK1/topic content as *unpublished* teacher drafts.

This source is AI-assisted editorial study material, NOT an authenticated copy of
an official HSK textbook. Existing rows and course publication states are never
changed. Missing Pinyin in dialogues is intentionally left blank for review.
"""

import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.lesson_content import LessonSection, LessonSectionLine
from app.models.vocabulary import Vocabulary

DATA_FILE = Path(__file__).resolve().parents[2] / "data" / "editorial_hsk1_topics_v2.json"
CORE_CODE = "HSK1_ED_2026"
TOPIC_CODES = {
    "topic-office": "CD_VANPHONG_26",
    "topic-factory": "CD_NHAMAY_26",
    "topic-logistics": "CD_KHOVAN_26",
    "topic-business": "CD_KINHDOANH_26",
    "topic-restaurant": "CD_NHAHANG_26",
    "topic-travel": "CD_DULICH_26",
}


def load_dataset():
    with DATA_FILE.open(encoding="utf-8") as file:
        data = json.load(file)
    assert len(data["hsK1_15_stages"]) == 15
    assert len(data["hsK1_30_units"]) == 30
    assert len(data["hsK1_vocabulary"]) == 300
    assert len(data["specialized_courses_6"]) == 6
    assert len(data["specialized_lessons_30"]) == 30
    assert len({item["id"] for item in data["hsK1_vocabulary"]}) == 300
    unit_keys = {unit["id"] for unit in data["hsK1_30_units"]}
    assert len(unit_keys) == 30
    assert all(set(stage["unit_ids"]).issubset(unit_keys) for stage in data["hsK1_15_stages"])
    assert set(item["id"] for item in data["specialized_courses_6"]) == set(TOPIC_CODES)
    return data


def _course(db: Session, *, code, title, description, lessons, stats):
    existing = db.scalar(select(Course).where(Course.code == code))
    if existing is not None:
        # Never touch pre-existing course fields, even if someone has enabled it.
        if existing.title != title:
            raise ValueError(f"Mã {code} đã thuộc khóa học khác. Dừng để tránh ghi đè.")
        stats["courses_existing"] += 1
        return existing
    course = Course(code=code, title=title, description=description,
                    level="HSK1" if code == CORE_CODE else "CHU_DE",
                    total_lessons=lessons, is_active=False)
    db.add(course)
    db.flush()
    stats["courses_created"] += 1
    return course


def _section(db, lesson_id, key, kind, title, lines, stats):
    if not lines:
        return
    section = LessonSection(lesson_id=lesson_id, section_key=key, section_type=kind,
                            title=title, order_index=stats["sections_created"] + 1,
                            source_type="editorial", source_pdf_page=None)
    db.add(section)
    db.flush()
    stats["sections_created"] += 1
    for idx, entry in enumerate(lines, 1):
        db.add(LessonSectionLine(
            section_id=section.id, order_index=idx,
            speaker=entry.get("speaker"), hanzi=entry["hanzi"],
            # The editorial source lacks sentence Pinyin. DO NOT invent it.
            pinyin=entry.get("pinyin", ""),
            meaning_vi=entry.get("meaning_vi", ""), source_pdf_page=None))
        stats["lines_created"] += 1


def _vocab(db, lesson_id, words, stats):
    for idx, word in enumerate(words, 1):
        db.add(Vocabulary(lesson_id=lesson_id, order_index=idx,
                          hanzi=word["hanzi"], pinyin=word["pinyin"],
                          meaning_vi=word["meaning_vi"][:255],
                          word_type="editorial"))
        stats["words_created"] += 1


def _exercises(db, lesson_id, exercises, stats):
    # Existing teacher exercise UI and quiz scorer only support multi-choice.
    # Open-ended / listening drafts remain in source JSON, not misrepresented.
    for row in exercises:
        options = row.get("options")
        answer = row.get("answer")
        if not (isinstance(options, list) and 2 <= len(options) <= 8
                and len(set(options)) == len(options) and answer in options):
            stats["open_ended_not_imported"] += 1
            continue
        db.add(Exercise(lesson_id=lesson_id,
                        order_index=stats["per_lesson_quiz_index"],
                        exercise_type="multiple_choice", question=row["prompt"],
                        options=options, correct_answer=answer,
                        explanation_vi="Bài tự biên soạn; chờ Teacher kiểm duyệt."))
        stats["per_lesson_quiz_index"] += 1
        stats["questions_created"] += 1


def _new_lesson(db, course, number, title, objective, minutes, stats):
    existing = db.scalar(select(Lesson).where(
        Lesson.course_id == course.id, Lesson.lesson_number == number))
    if existing is not None:
        # Idempotent: no edits, no deletions, no publishing, no duplicate questions.
        stats["lessons_existing"] += 1
        return None
    lesson = Lesson(course_id=course.id, lesson_number=number,
                    title=title[:200], objective=objective,
                    estimated_minutes=minutes, is_published=False)
    db.add(lesson)
    db.flush()
    stats["lessons_created"] += 1
    return lesson


def import_drafts(db: Session):
    """Import in caller-managed DB transaction; no commit here."""
    data = load_dataset()
    units = {u["id"]: u for u in data["hsK1_30_units"]}
    vocab = {w["id"]: w for w in data["hsK1_vocabulary"]}
    questions = {}
    for exercise in data["hsK1_exercises"] + data["specialized_exercises"]:
        questions[exercise["id"]] = exercise
    specialized = {u["id"]: u for u in data["specialized_lessons_30"]}

    stats = dict(courses_created=0, courses_existing=0,
                 lessons_created=0, lessons_existing=0, words_created=0,
                 questions_created=0, sections_created=0, lines_created=0,
                 grammar_created=0, open_ended_not_imported=0,
                 per_lesson_quiz_index=1)

    course = _course(db, code=CORE_CODE,
        title="HSK 1 — Bộ học liệu tự biên soạn (15 chặng)",
        description="15 chặng gồm 30 phần học tự biên soạn. BẢN NHÁP; KHÔNG PHẢI GIÁO TRÌNH GỐC.",
        lessons=15, stats=stats)
    for n, stage in enumerate(data["hsK1_15_stages"], 1):
        lesson = _new_lesson(db, course, n, stage["title_vi"],
            f"{stage['description_vi']} — Bản nháp tự biên soạn; chờ Teacher rà soát.",
            stage["estimated_minutes"], stats)
        if lesson is None:
            continue
        lesson_units = [units[key] for key in stage["unit_ids"]]
        _vocab(db, lesson.id,
               [vocab[word_id] for unit in lesson_units for word_id in unit["vocabulary_ids"]], stats)
        idx = 1
        for unit in lesson_units:
            for gram in unit.get("grammar", []):
                sample = gram.get("sample", {})
                db.add(GrammarPoint(lesson_id=lesson.id, order_index=idx,
                    title=gram["title"], explanation_vi=gram["explanation_vi"],
                    example_hanzi=sample.get("hanzi"),
                    example_meaning_vi=sample.get("meaning_vi")))
                idx += 1
                stats["grammar_created"] += 1
            _section(db, lesson.id, f"{unit['id']}_dialogue", "dialogue",
                f"Hội thoại — {unit['title_vi']}", unit.get("dialogue", []), stats)
            reading = unit.get("reading")
            if reading and reading.get("hanzi"):
                _section(db, lesson.id, f"{unit['id']}_reading", "reading",
                    f"Bài đọc — {unit['title_vi']}", [reading], stats)
        stats["per_lesson_quiz_index"] = 1
        _exercises(db, lesson.id,
            [questions[qid] for unit in lesson_units for qid in unit.get("exercise_ids", [])], stats)

    for group in data["specialized_courses_6"]:
        course = _course(db, code=TOPIC_CODES[group["id"]],
            title=f"Chủ đề — {group['title_vi']}",
            description="Chủ đề giao tiếp mở rộng ngoài HSK1; bài tự biên soạn, chờ Teacher kiểm duyệt.",
            lessons=5, stats=stats)
        for lesson_id in group["lesson_ids"]:
            content = specialized[lesson_id]
            lesson = _new_lesson(db, course, content["order"], content["title_vi"],
                content["objective_vi"] + " — Bản nháp, chưa phải học liệu chính thức.",
                content["estimated_minutes"], stats)
            if lesson is None:
                continue
            _vocab(db, lesson.id, content.get("vocabulary", []), stats)
            _section(db, lesson.id, f"{lesson_id}_dialogue", "dialogue",
                "Hội thoại tình huống", content.get("dialogue", []), stats)
            reading = content.get("reading")
            if reading and reading.get("hanzi"):
                _section(db, lesson.id, f"{lesson_id}_reading", "reading",
                    "Bài đọc tình huống", [reading], stats)
            stats["per_lesson_quiz_index"] = 1
            _exercises(db, lesson.id, [questions[qid] for qid in content["exercise_ids"]], stats)

    stats.pop("per_lesson_quiz_index")
    return stats
