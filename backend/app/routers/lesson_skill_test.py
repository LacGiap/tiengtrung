"""End-of-lesson 3-skill assessment (Từ mới trắc nghiệm · Kiểm tra Nghe · Kiểm tra Nói).

Builds a deterministic, server-authoritative skill test from each lesson's real
PostgreSQL content (vocabularies, exercises, dialogue lines, listening exercises),
grades every skill independently, stores attempts in `lesson_skill_test_attempts`,
and marks the lesson completed when the learner passes all skills.
"""
from __future__ import annotations

from datetime import datetime, timezone
from difflib import SequenceMatcher
import json
import random
import re
import unicodedata
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user
from app.db.database import Base, engine, get_db
from app.models.course import Course
from app.models.exercise import Exercise
from app.models.lesson import Lesson
from app.models.lesson_content import LessonSection
from app.models.lesson_skill_test import LessonSkillTestAttempt
from app.models.listening import ListeningExercise, UserListeningResult
from app.models.user import User
from app.models.user_lesson_progress import UserLessonProgress
from app.models.vocabulary import Vocabulary
from app.services.exercise_grading import grade_exercise_answer
from app.services.hsk1_title_display_v1581 import public_lesson_title

# Ensure table exists automatically on startup
Base.metadata.create_all(bind=engine, tables=[LessonSkillTestAttempt.__table__])

router = APIRouter(prefix="/learning", tags=["Kiểm tra 3 kỹ năng cuối bài"])

PASS_OVERALL_MIN = 70
PASS_SKILL_MIN = 60
SPEAKING_ITEM_PASS_MIN = 70

_PUNCT_RE = re.compile(r"[\s，。！？、；：,.!?;:\"'“”‘’（）()\[\]【】…—\-·]+")


def _normalize_zh(text: str) -> str:
    return _PUNCT_RE.sub("", unicodedata.normalize("NFKC", (text or "").strip())).lower()


def _normalize_pinyin(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", (text or "").strip().lower())
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    stripped = stripped.replace("ü", "v").replace("u:", "v")
    return re.sub(r"[^a-z0-9]", "", stripped)


def _score_speaking_item(spoken: str, expected_hanzi: str, expected_pinyin: str) -> int:
    raw = (spoken or "").strip()
    if not raw:
        return 0
    actual_zh = _normalize_zh(raw)
    target_zh = _normalize_zh(expected_hanzi)
    zh_ratio = SequenceMatcher(None, actual_zh, target_zh).ratio() if (actual_zh and target_zh) else 0.0

    # Allow Pinyin fallback matching if user has no microphone and typed Pinyin
    has_hanzi = bool(re.search(r"[\u4e00-\u9fff]", raw))
    py_ratio = 0.0
    if not has_hanzi and expected_pinyin:
        actual_py = _normalize_pinyin(raw)
        target_py = _normalize_pinyin(expected_pinyin)
        if actual_py and target_py:
            py_ratio = SequenceMatcher(None, actual_py, target_py).ratio()

    best = max(zh_ratio, py_ratio)
    return int(round(min(1.0, max(0.0, best)) * 100))


def _load_accessible_lesson(db: Session, lesson_id: int, current_user: User) -> tuple[Lesson, Course]:
    lesson = db.get(Lesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy bài học.")
    course = db.get(Course, lesson.course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy khóa học.")

    role = str(getattr(getattr(current_user, "role", None), "value", getattr(current_user, "role", "")) or "").strip().lower()
    if role not in {"teacher", "admin"} and (not course.is_active or not lesson.is_published):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bài học chưa được xuất bản.")
    return lesson, course


def _build_skill_test_bank(db: Session, lesson: Lesson) -> dict[str, list[dict[str, Any]]]:
    """Deterministically build Vocabulary MCQ, Listening, and Speaking items for a lesson."""
    rng = random.Random(lesson.id * 997 + (lesson.lesson_number or 1) * 31)

    vocabularies = db.scalars(
        select(Vocabulary)
        .where(Vocabulary.lesson_id == lesson.id)
        .order_by(Vocabulary.order_index, Vocabulary.id)
    ).all()

    # Fallback pool of distractors from the same course so even tiny lessons have 4 options
    course_vocabs = db.scalars(
        select(Vocabulary)
        .join(Lesson, Vocabulary.lesson_id == Lesson.id)
        .where(Lesson.course_id == lesson.course_id, Lesson.is_published.is_(True))
        .limit(80)
    ).all()

    exercises = db.scalars(
        select(Exercise)
        .where(Exercise.lesson_id == lesson.id)
        .order_by(Exercise.order_index, Exercise.id)
    ).all()

    listening_rows = db.scalars(
        select(ListeningExercise)
        .where(ListeningExercise.lesson_id == lesson.id)
        .order_by(ListeningExercise.order_index, ListeningExercise.id)
    ).all()

    sections = db.scalars(
        select(LessonSection)
        .options(selectinload(LessonSection.lines))
        .where(LessonSection.lesson_id == lesson.id)
        .order_by(LessonSection.order_index, LessonSection.id)
    ).all()
    dialogue_lines = [
        line
        for sec in sections
        for line in sorted(sec.lines or [], key=lambda r: (r.order_index, r.id))
        if (line.hanzi or "").strip() and (line.meaning_vi or "").strip()
    ]

    all_meanings = list(dict.fromkeys((v.meaning_vi or "").strip() for v in [*vocabularies, *course_vocabs] if (v.meaning_vi or "").strip()))
    all_hanzi = list(dict.fromkeys((v.hanzi or "").strip() for v in [*vocabularies, *course_vocabs] if (v.hanzi or "").strip()))

    # ---------------------------------------------------------
    # 1) KỸ NĂNG 1 — TỪ MỚI & TRẮC NGHIỆM (tối đa 6 câu)
    # ---------------------------------------------------------
    vocab_questions: list[dict[str, Any]] = []
    valid_vocabs = [v for v in vocabularies if (v.hanzi or "").strip() and (v.meaning_vi or "").strip()]
    vocab_picks = list(valid_vocabs)
    rng.shuffle(vocab_picks)

    # Generate up to 4 pure vocabulary multiple-choice questions directly from lesson words
    target_vocab_mcq = 4 if len(exercises) >= 2 else 6
    for idx, word in enumerate(vocab_picks[:target_vocab_mcq], start=1):
        hanzi = word.hanzi.strip()
        pinyin = (word.pinyin or "").strip()
        meaning = word.meaning_vi.strip()
        ask_hanzi = (idx % 2 == 0)

        if ask_hanzi:
            distractors = [h for h in all_hanzi if h != hanzi]
            rng.shuffle(distractors)
            opts = [hanzi, *distractors[:3]]
            if len(opts) < 2:
                continue
            rng.shuffle(opts)
            vocab_questions.append({
                "id": f"voc_mcq_{word.id}",
                "source": "vocabulary",
                "question": f'Từ tiếng Trung nào có nghĩa là "{meaning}"?',
                "prompt_hanzi": None,
                "prompt_pinyin": None,
                "options": opts,
                "correct_answer": hanzi,
                "explanation_vi": f"{hanzi} ({pinyin}) có nghĩa là: {meaning}.",
            })
        else:
            distractors = [m for m in all_meanings if m != meaning]
            rng.shuffle(distractors)
            opts = [meaning, *distractors[:3]]
            if len(opts) < 2:
                continue
            rng.shuffle(opts)
            vocab_questions.append({
                "id": f"voc_mcq_{word.id}",
                "source": "vocabulary",
                "question": f'Từ "{hanzi}" có nghĩa tiếng Việt là gì?',
                "prompt_hanzi": hanzi,
                "prompt_pinyin": pinyin,
                "options": opts,
                "correct_answer": meaning,
                "explanation_vi": f"{hanzi} ({pinyin}) nghĩa là: {meaning}.",
            })

    # Complement with up to 2 teacher-authored MCQ/True-False exercises from DB (up to 6 total)
    mc_exercises = [
        ex for ex in exercises
        if (ex.exercise_type or "multiple_choice") in {"multiple_choice", "true_false"}
        and isinstance(ex.options, list) and len(ex.options) >= 2 and (ex.question or "").strip()
    ]
    for ex in mc_exercises[: max(0, 6 - len(vocab_questions))]:
        vocab_questions.append({
            "id": f"db_ex_{ex.id}",
            "source": "exercise",
            "exercise_obj": ex,
            "question": ex.question.strip(),
            "prompt_hanzi": None,
            "prompt_pinyin": None,
            "options": [str(o) for o in ex.options],
            "correct_answer": str(ex.correct_answer),
            "explanation_vi": ex.explanation_vi or f"Đáp án đúng là: {ex.correct_answer}.",
        })

    # ---------------------------------------------------------
    # 2) KỸ NĂNG 2 — KIỂM TRA NGHE (tối đa 4 câu)
    # ---------------------------------------------------------
    listening_questions: list[dict[str, Any]] = []
    for ex in listening_rows[:4]:
        opts = [str(o) for o in (ex.options or []) if str(o).strip()]
        if len(opts) >= 2:
            listening_questions.append({
                "id": f"db_listen_{ex.id}",
                "question": ex.question or "Nghe và chọn đáp án đúng.",
                "audio_text": ex.audio_text,
                "audio_pinyin": ex.audio_pinyin or "",
                "audio_meaning": ex.audio_meaning or "",
                "options": opts,
                "correct_answer": str(ex.correct_answer),
                "explanation_vi": ex.explanation_vi or "",
            })

    if len(listening_questions) < 4:
        used_audio: set[str] = {q["audio_text"] for q in listening_questions}
        # First use short dialogue lines from the lesson for realistic sentence listening
        short_lines = [
            ln for ln in dialogue_lines
            if 2 <= len(_normalize_zh(ln.hanzi)) <= 22 and ln.hanzi.strip() not in used_audio
        ]
        rng.shuffle(short_lines)
        all_line_meanings = list(dict.fromkeys([ln.meaning_vi.strip() for ln in dialogue_lines if (ln.meaning_vi or "").strip()] + all_meanings))

        for ln in short_lines:
            if len(listening_questions) >= 4:
                break
            meaning = ln.meaning_vi.strip()
            distractors = [m for m in all_line_meanings if m != meaning]
            rng.shuffle(distractors)
            opts = [meaning, *distractors[:3]]
            if len(opts) < 2:
                continue
            rng.shuffle(opts)
            used_audio.add(ln.hanzi.strip())
            listening_questions.append({
                "id": f"auto_listen_line_{ln.id}",
                "question": "Nghe câu hội thoại trong bài và chọn nghĩa tiếng Việt đúng:",
                "audio_text": ln.hanzi.strip(),
                "audio_pinyin": (ln.pinyin or "").strip(),
                "audio_meaning": meaning,
                "options": opts,
                "correct_answer": meaning,
                "explanation_vi": f'Câu vừa nghe là "{ln.hanzi.strip()}" ({ln.pinyin or ""}) — {meaning}.',
            })

        # Fill remaining listening slots with lesson vocabularies (listen -> choose Hanzi or meaning)
        listen_vocabs = [v for v in valid_vocabs if v.hanzi.strip() not in used_audio]
        rng.shuffle(listen_vocabs)
        for idx, word in enumerate(listen_vocabs):
            if len(listening_questions) >= 4:
                break
            hanzi = word.hanzi.strip()
            pinyin = (word.pinyin or "").strip()
            meaning = word.meaning_vi.strip()
            if idx % 2 == 0:
                distractors = [m for m in all_meanings if m != meaning]
                rng.shuffle(distractors)
                opts = [meaning, *distractors[:3]]
                if len(opts) < 2:
                    continue
                rng.shuffle(opts)
                listening_questions.append({
                    "id": f"auto_listen_voc_{word.id}",
                    "question": "Nghe từ mới trong bài và chọn nghĩa đúng:",
                    "audio_text": hanzi,
                    "audio_pinyin": pinyin,
                    "audio_meaning": meaning,
                    "options": opts,
                    "correct_answer": meaning,
                    "explanation_vi": f"Từ vừa nghe là {hanzi} ({pinyin}) — {meaning}.",
                })
            else:
                distractors = [h for h in all_hanzi if h != hanzi]
                rng.shuffle(distractors)
                opts = [hanzi, *distractors[:3]]
                if len(opts) < 2:
                    continue
                rng.shuffle(opts)
                listening_questions.append({
                    "id": f"auto_listen_voc_{word.id}",
                    "question": "Nghe phát âm và chọn đúng chữ Hán tương ứng:",
                    "audio_text": hanzi,
                    "audio_pinyin": pinyin,
                    "audio_meaning": meaning,
                    "options": opts,
                    "correct_answer": hanzi,
                    "explanation_vi": f"Âm vừa nghe là {hanzi} ({pinyin}) — {meaning}.",
                })
            used_audio.add(hanzi)

    # ---------------------------------------------------------
    # 3) KỸ NĂNG 3 — KIỂM TRA NÓI (3–4 câu/từ trọng tâm)
    # ---------------------------------------------------------
    speaking_questions: list[dict[str, Any]] = []
    used_speak: set[str] = set()

    # 2 key vocabulary words
    speak_vocabs = [v for v in valid_vocabs if len(_normalize_zh(v.hanzi)) >= 2] or list(valid_vocabs)
    rng.shuffle(speak_vocabs)
    for word in speak_vocabs[:2]:
        hz = word.hanzi.strip()
        if hz in used_speak:
            continue
        used_speak.add(hz)
        speaking_questions.append({
            "id": f"speak_voc_{word.id}",
            "prompt_type": "word",
            "label": "Đọc to từ mới",
            "target_hanzi": hz,
            "target_pinyin": (word.pinyin or "").strip(),
            "meaning_vi": word.meaning_vi.strip(),
        })

    # 2 short dialogue sentences
    speak_lines = [
        ln for ln in dialogue_lines
        if 2 <= len(_normalize_zh(ln.hanzi)) <= 18 and ln.hanzi.strip() not in used_speak
    ]
    rng.shuffle(speak_lines)
    for ln in speak_lines[:2]:
        hz = ln.hanzi.strip()
        used_speak.add(hz)
        speaking_questions.append({
            "id": f"speak_line_{ln.id}",
            "prompt_type": "sentence",
            "label": "Đọc to câu hội thoại",
            "target_hanzi": hz,
            "target_pinyin": (ln.pinyin or "").strip(),
            "meaning_vi": ln.meaning_vi.strip(),
        })

    # If lesson had no dialogue lines, fill up to 3–4 items from remaining vocabularies
    for word in speak_vocabs:
        if len(speaking_questions) >= 3:
            break
        hz = word.hanzi.strip()
        if hz in used_speak:
            continue
        used_speak.add(hz)
        speaking_questions.append({
            "id": f"speak_voc_{word.id}",
            "prompt_type": "word",
            "label": "Đọc to từ mới",
            "target_hanzi": hz,
            "target_pinyin": (word.pinyin or "").strip(),
            "meaning_vi": word.meaning_vi.strip(),
        })

    return {
        "vocab": vocab_questions,
        "listening": listening_questions,
        "speaking": speaking_questions,
    }


def _serialize_attempt_summary(attempt: LessonSkillTestAttempt | None) -> dict[str, Any] | None:
    if not attempt:
        return None
    return {
        "id": attempt.id,
        "vocab_score": attempt.vocab_score,
        "vocab_correct": attempt.vocab_correct,
        "vocab_total": attempt.vocab_total,
        "listening_score": attempt.listening_score,
        "listening_correct": attempt.listening_correct,
        "listening_total": attempt.listening_total,
        "speaking_score": attempt.speaking_score,
        "speaking_correct": attempt.speaking_correct,
        "speaking_total": attempt.speaking_total,
        "overall_score": attempt.overall_score,
        "passed": attempt.passed,
        "created_at": attempt.created_at.isoformat() if attempt.created_at else None,
    }


class SkillTestSubmitRequest(BaseModel):
    vocab_answers: dict[str, str] = Field(default_factory=dict)
    listening_answers: dict[str, str] = Field(default_factory=dict)
    speaking_answers: dict[str, str] = Field(default_factory=dict)


class SingleSkillCheckRequest(BaseModel):
    skill: str = Field(..., pattern="^(vocab|listening|speaking)$")
    answers: dict[str, str] = Field(default_factory=dict)


def _grade_vocab_items(bank_vocab: list[dict[str, Any]], answers: dict[str, str]) -> tuple[list[dict[str, Any]], int, int, int]:
    results: list[dict[str, Any]] = []
    correct = 0
    for q in bank_vocab:
        user_ans = (answers.get(q["id"]) or "").strip()
        if q.get("source") == "exercise" and q.get("exercise_obj") is not None:
            ex_obj = q["exercise_obj"]
            is_ok = bool(user_ans) and grade_exercise_answer(
                ex_obj.exercise_type or "multiple_choice",
                user_ans,
                str(ex_obj.correct_answer),
                ex_obj.options if isinstance(ex_obj.options, list) else None,
            )
        else:
            is_ok = user_ans.lower() == str(q["correct_answer"]).strip().lower()
        if is_ok:
            correct += 1
        results.append({
            "id": q["id"],
            "question": q["question"],
            "prompt_hanzi": q["prompt_hanzi"],
            "user_answer": user_ans,
            "correct_answer": q["correct_answer"],
            "correct": is_ok,
            "explanation_vi": q["explanation_vi"],
        })
    total = len(bank_vocab)
    score = round((correct / total) * 100) if total else 100
    return results, correct, total, score


def _grade_listening_items(bank_listening: list[dict[str, Any]], answers: dict[str, str]) -> tuple[list[dict[str, Any]], int, int, int]:
    results: list[dict[str, Any]] = []
    correct = 0
    for q in bank_listening:
        user_ans = (answers.get(q["id"]) or "").strip()
        is_ok = user_ans.lower() == str(q["correct_answer"]).strip().lower()
        if is_ok:
            correct += 1
        results.append({
            "id": q["id"],
            "question": q["question"],
            "audio_text": q["audio_text"],
            "audio_pinyin": q["audio_pinyin"],
            "audio_meaning": q["audio_meaning"],
            "user_answer": user_ans,
            "correct_answer": q["correct_answer"],
            "correct": is_ok,
            "explanation_vi": q["explanation_vi"],
        })
    total = len(bank_listening)
    score = round((correct / total) * 100) if total else 100
    return results, correct, total, score


def _grade_speaking_items(bank_speaking: list[dict[str, Any]], answers: dict[str, str]) -> tuple[list[dict[str, Any]], int, int, int]:
    results: list[dict[str, Any]] = []
    correct = 0
    scores_sum = 0
    for q in bank_speaking:
        spoken = (answers.get(q["id"]) or "").strip()
        item_score = _score_speaking_item(spoken, q["target_hanzi"], q["target_pinyin"])
        is_ok = item_score >= SPEAKING_ITEM_PASS_MIN
        if is_ok:
            correct += 1
        scores_sum += item_score
        results.append({
            "id": q["id"],
            "label": q["label"],
            "target_hanzi": q["target_hanzi"],
            "target_pinyin": q["target_pinyin"],
            "meaning_vi": q["meaning_vi"],
            "spoken_text": spoken,
            "score": item_score,
            "correct": is_ok,
        })
    total = len(bank_speaking)
    score = round(scores_sum / total) if total else 100
    return results, correct, total, score


@router.get("/lessons/{lesson_id}/skill-test")
def get_lesson_skill_test(
    lesson_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson, course = _load_accessible_lesson(db, lesson_id, current_user)
    bank = _build_skill_test_bank(db, lesson)

    attempts = db.scalars(
        select(LessonSkillTestAttempt)
        .where(
            LessonSkillTestAttempt.user_id == current_user.id,
            LessonSkillTestAttempt.lesson_id == lesson.id,
        )
        .order_by(LessonSkillTestAttempt.created_at.desc(), LessonSkillTestAttempt.id.desc())
        .limit(20)
    ).all()
    latest_attempt = attempts[0] if attempts else None
    best_attempt = max(attempts, key=lambda a: (int(a.passed), a.overall_score, a.id), default=None)

    return {
        "lesson_id": lesson.id,
        "lesson_number": lesson.lesson_number,
        "lesson_title": public_lesson_title(db, lesson) if course.code == "HSK1_ED_2026" else lesson.title,
        "course_code": course.code,
        "pass_overall_min": PASS_OVERALL_MIN,
        "pass_skill_min": PASS_SKILL_MIN,
        "vocab_questions": [
            {
                "id": q["id"],
                "source": q["source"],
                "question": q["question"],
                "prompt_hanzi": q["prompt_hanzi"],
                "prompt_pinyin": q["prompt_pinyin"],
                "options": q["options"],
            }
            for q in bank["vocab"]
        ],
        "listening_questions": [
            {
                "id": q["id"],
                "question": q["question"],
                "audio_text": q["audio_text"],
                "options": q["options"],
            }
            for q in bank["listening"]
        ],
        "speaking_questions": [
            {
                "id": q["id"],
                "prompt_type": q["prompt_type"],
                "label": q["label"],
                "target_hanzi": q["target_hanzi"],
                "target_pinyin": q["target_pinyin"],
                "meaning_vi": q["meaning_vi"],
            }
            for q in bank["speaking"]
        ],
        "latest_attempt": _serialize_attempt_summary(latest_attempt),
        "best_attempt": _serialize_attempt_summary(best_attempt),
        "attempts_count": len(attempts),
    }


@router.post("/lessons/{lesson_id}/skill-test/check-skill")
def check_single_skill(
    lesson_id: int,
    payload: SingleSkillCheckRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson, _course = _load_accessible_lesson(db, lesson_id, current_user)
    bank = _build_skill_test_bank(db, lesson)
    if payload.skill == "vocab":
        results, correct, total, score = _grade_vocab_items(bank["vocab"], payload.answers)
        label = "Từ mới & Trắc nghiệm"
    elif payload.skill == "listening":
        results, correct, total, score = _grade_listening_items(bank["listening"], payload.answers)
        label = "Kiểm tra Nghe"
    else:
        results, correct, total, score = _grade_speaking_items(bank["speaking"], payload.answers)
        label = "Kiểm tra Nói"
    return {
        "skill": payload.skill,
        "label": label,
        "score": score,
        "correct": correct,
        "wrong": max(0, total - correct),
        "total": total,
        "passed": total == 0 or score >= PASS_SKILL_MIN,
        "pass_skill_min": PASS_SKILL_MIN,
        "results": results,
    }


@router.post("/lessons/{lesson_id}/skill-test/submit")
def submit_lesson_skill_test(
    lesson_id: int,
    payload: SkillTestSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson, course = _load_accessible_lesson(db, lesson_id, current_user)
    bank = _build_skill_test_bank(db, lesson)

    # 1. Grade Vocabulary & MCQ
    vocab_results, vocab_correct, vocab_total, vocab_score = _grade_vocab_items(bank["vocab"], payload.vocab_answers)

    # 2. Grade Listening
    listening_results, listening_correct, listening_total, listening_score = _grade_listening_items(
        bank["listening"], payload.listening_answers
    )

    # 3. Grade Speaking
    speaking_results, speaking_correct, speaking_total, speaking_score = _grade_speaking_items(
        bank["speaking"], payload.speaking_answers
    )

    active_scores: list[int] = []
    if vocab_total > 0:
        active_scores.append(vocab_score)
    if listening_total > 0:
        active_scores.append(listening_score)
    if speaking_total > 0:
        active_scores.append(speaking_score)

    overall_score = round(sum(active_scores) / len(active_scores)) if active_scores else 100
    passed = overall_score >= PASS_OVERALL_MIN and all(sc >= PASS_SKILL_MIN for sc in active_scores)

    recommendations: list[str] = []
    if vocab_total > 0 and vocab_score < PASS_SKILL_MIN:
        recommendations.append(f"Từ mới & Trắc nghiệm mới đạt {vocab_score}% (cần ≥ {PASS_SKILL_MIN}%). Hãy lật lại thẻ từ vựng trong bài.")
    if listening_total > 0 and listening_score < PASS_SKILL_MIN:
        recommendations.append(f"Kỹ năng Nghe mới đạt {listening_score}% (cần ≥ {PASS_SKILL_MIN}%). Hãy nghe lại chậm và đối chiếu bản chép.")
    if speaking_total > 0 and speaking_score < PASS_SKILL_MIN:
        recommendations.append(f"Kỹ năng Nói mới đạt {speaking_score}% (cần ≥ {PASS_SKILL_MIN}%). Hãy bấm nghe mẫu và đọc rõ từng âm tiết theo Pinyin.")
    if passed:
        recommendations.append("Xuất sắc! Bạn đã đạt chuẩn cả 3 kỹ năng của bài học và đủ điều kiện học tiếp bài kế tiếp.")

    details_payload = {
        "vocab": vocab_results,
        "listening": listening_results,
        "speaking": speaking_results,
    }
    attempt = LessonSkillTestAttempt(
        user_id=current_user.id,
        lesson_id=lesson.id,
        vocab_score=vocab_score,
        vocab_correct=vocab_correct,
        vocab_total=vocab_total,
        listening_score=listening_score,
        listening_correct=listening_correct,
        listening_total=listening_total,
        speaking_score=speaking_score,
        speaking_correct=speaking_correct,
        speaking_total=speaking_total,
        overall_score=overall_score,
        passed=passed,
        details_json=json.dumps(details_payload, ensure_ascii=False),
    )
    db.add(attempt)

    # Sync listening score into UserListeningResult so analytics & AI tutor stay updated
    if listening_total > 0:
        existing_listen = db.scalar(
            select(UserListeningResult).where(
                UserListeningResult.user_id == current_user.id,
                UserListeningResult.lesson_id == lesson.id,
            )
        )
        if existing_listen:
            existing_listen.latest_score = listening_score
            existing_listen.latest_correct = listening_correct
            existing_listen.latest_total = listening_total
            existing_listen.best_score = max(existing_listen.best_score, listening_score)
            existing_listen.attempts = (existing_listen.attempts or 0) + 1
        else:
            db.add(
                UserListeningResult(
                    user_id=current_user.id,
                    lesson_id=lesson.id,
                    latest_score=listening_score,
                    latest_correct=listening_correct,
                    latest_total=listening_total,
                    best_score=listening_score,
                    attempts=1,
                )
            )

    # Mark lesson completed on pass (unlocks next lesson in sequence)
    progress = db.scalar(
        select(UserLessonProgress).where(
            UserLessonProgress.user_id == current_user.id,
            UserLessonProgress.lesson_id == lesson.id,
        )
    )
    now_utc = datetime.now(timezone.utc)
    if passed:
        if progress:
            progress.status = "completed"
            progress.progress_percent = 100
            progress.stage_key = "finish"
            progress.stage_label = "Hoàn thành kiểm tra 3 kỹ năng"
            if progress.started_at is None:
                progress.started_at = now_utc
            progress.completed_at = progress.completed_at or now_utc
        else:
            db.add(
                UserLessonProgress(
                    user_id=current_user.id,
                    lesson_id=lesson.id,
                    status="completed",
                    progress_percent=100,
                    stage_key="finish",
                    stage_label="Hoàn thành kiểm tra 3 kỹ năng",
                    started_at=now_utc,
                    completed_at=now_utc,
                )
            )
    else:
        if progress:
            progress.progress_percent = max(progress.progress_percent or 0, 85)
            progress.stage_key = "quiz"
            progress.stage_label = "Kiểm tra 3 kỹ năng"
            if progress.status == "not_started":
                progress.status = "in_progress"
                progress.started_at = progress.started_at or now_utc
        else:
            db.add(
                UserLessonProgress(
                    user_id=current_user.id,
                    lesson_id=lesson.id,
                    status="in_progress",
                    progress_percent=85,
                    stage_key="quiz",
                    stage_label="Kiểm tra 3 kỹ năng",
                    started_at=now_utc,
                )
            )

    db.commit()
    db.refresh(attempt)

    # Find the next published lesson in the same course
    next_lesson_row = db.scalar(
        select(Lesson)
        .where(
            Lesson.course_id == lesson.course_id,
            Lesson.is_published.is_(True),
            Lesson.lesson_number > lesson.lesson_number,
        )
        .order_by(Lesson.lesson_number.asc())
        .limit(1)
    )
    next_lesson = (
        {
            "id": next_lesson_row.id,
            "lesson_number": next_lesson_row.lesson_number,
            "title": public_lesson_title(db, next_lesson_row) if course.code == "HSK1_ED_2026" else next_lesson_row.title,
        }
        if next_lesson_row
        else None
    )

    return {
        "attempt_id": attempt.id,
        "passed": passed,
        "overall_score": overall_score,
        "pass_overall_min": PASS_OVERALL_MIN,
        "pass_skill_min": PASS_SKILL_MIN,
        "skills": {
            "vocab": {
                "label": "Từ mới & Trắc nghiệm",
                "score": vocab_score,
                "correct": vocab_correct,
                "total": vocab_total,
                "passed": vocab_total == 0 or vocab_score >= PASS_SKILL_MIN,
                "results": vocab_results,
            },
            "listening": {
                "label": "Kiểm tra Nghe",
                "score": listening_score,
                "correct": listening_correct,
                "total": listening_total,
                "passed": listening_total == 0 or listening_score >= PASS_SKILL_MIN,
                "results": listening_results,
            },
            "speaking": {
                "label": "Kiểm tra Nói",
                "score": speaking_score,
                "correct": speaking_correct,
                "total": speaking_total,
                "passed": speaking_total == 0 or speaking_score >= PASS_SKILL_MIN,
                "results": speaking_results,
            },
        },
        "recommendations": recommendations,
        "next_lesson": next_lesson,
    }
