"""HSK Mock Exam Room (Student) & HSK Exam Management/Importer (Teacher) APIs."""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import Base, SessionLocal, engine, get_db
from app.models.gamification import UserGamification
from app.models.hsk_exam import HskExam, HskExamAttempt
from app.models.notification import TeacherAnnouncement
from app.models.user import User
from app.services.hsk_exam_importer import (
    EXAMS_STORAGE_ROOT,
    import_hanban_exam_package,
    sanitize_exam_code,
)
from app.services.hsk_exam_seed_data import build_h10000_seed, build_hsk30_practice_seeds

student_router = APIRouter(prefix="/exams", tags=["Phòng thi thử HSK"])
teacher_router = APIRouter(prefix="/teacher/exams", tags=["Giảng viên - Quản lý đề thi HSK"])

MIME_BY_EXT = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


def _bootstrap_exam_tables_and_seeds() -> None:
    try:
        Base.metadata.create_all(
            bind=engine,
            tables=[HskExam.__table__, HskExamAttempt.__table__],
        )
        with SessionLocal() as db:
            seeds = [build_h10000_seed(), *build_hsk30_practice_seeds()]
            changed = False
            for seed in seeds:
                existing = db.scalar(select(HskExam).where(HskExam.code == seed["code"]))
                if existing is None:
                    db.add(
                        HskExam(
                            code=seed["code"],
                            title=seed["title"],
                            level=seed["level"],
                            standard_version=seed["standard_version"],
                            description=seed["description"],
                            duration_minutes=seed["duration_minutes"],
                            total_score=seed["total_score"],
                            passing_score=seed["passing_score"],
                            question_count=seed["question_count"],
                            audio_filename=seed["audio_filename"],
                            payload_json=json.dumps(seed["payload"], ensure_ascii=False),
                            is_published=bool(seed["is_published"]),
                        )
                    )
                    changed = True
            if changed:
                db.commit()
    except Exception as exc:
        print(f"[HSKExams] Bootstrap warning: {exc}", flush=True)


_bootstrap_exam_tables_and_seeds()


def _require_teacher_or_admin(user: User) -> None:
    if (user.role or "").strip().lower() not in ("teacher", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ giảng viên hoặc quản trị viên mới có quyền quản lý đề thi.",
        )


def _load_payload(exam: HskExam) -> dict[str, Any]:
    try:
        parsed = json.loads(exam.payload_json or "{}")
        if isinstance(parsed, dict):
            return {
                "shared_banks": parsed.get("shared_banks") or {},
                "questions": parsed.get("questions") or [],
                "warnings": parsed.get("warnings") or [],
            }
    except Exception:
        pass
    return {"shared_banks": {}, "questions": [], "warnings": []}


def _audio_url_for(exam: HskExam) -> str | None:
    if not exam.audio_filename:
        return None
    audio_path = EXAMS_STORAGE_ROOT / exam.code / exam.audio_filename
    if audio_path.is_file():
        return f"/exams/media/{exam.code}/{exam.audio_filename}"
    return None


def _iso(dt: datetime | None) -> str:
    if dt is None:
        return datetime.now(timezone.utc).isoformat()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).isoformat()
    return dt.isoformat()


class SubmitExamRequest(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)
    flagged: list[int] = Field(default_factory=list)
    duration_seconds: int = Field(default=0, ge=0, le=36_000)


class SaveExamRequest(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    code: str | None = Field(default=None, max_length=80)
    level: str = Field(default="HSK 1", max_length=24)
    standard_version: str = Field(default="HSK 2.0", max_length=24)
    description: str = Field(default="", max_length=2000)
    duration_minutes: int = Field(default=40, ge=5, le=180)
    total_score: int = Field(default=200, ge=20, le=300)
    passing_score: int = Field(default=120, ge=10, le=300)
    shared_banks: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)
    questions: list[dict[str, Any]] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# PUBLIC MEDIA STREAMING (GET + HEAD for Android WebView & Desktop Browsers)
# ---------------------------------------------------------------------------
@student_router.api_route("/media/{exam_code}/{asset_path:path}", methods=["GET", "HEAD"])
def serve_exam_media(exam_code: str, asset_path: str):
    safe_code = sanitize_exam_code(exam_code)
    exam_dir = (EXAMS_STORAGE_ROOT / safe_code).resolve()
    candidate = (exam_dir / asset_path).resolve()
    try:
        candidate.relative_to(exam_dir)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Tệp không hợp lệ.") from exc
    if not candidate.is_file():
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp phương tiện của đề thi.")
    media_type = MIME_BY_EXT.get(candidate.suffix.lower(), "application/octet-stream")
    return FileResponse(
        path=str(candidate),
        media_type=media_type,
        headers={"Accept-Ranges": "bytes", "Cache-Control": "public, max-age=86400"},
    )


# ---------------------------------------------------------------------------
# STUDENT ENDPOINTS
# ---------------------------------------------------------------------------
@student_router.get("")
def list_published_exams(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exams = db.scalars(
        select(HskExam)
        .where(HskExam.is_published.is_(True))
        .order_by(HskExam.level.asc(), HskExam.id.asc())
    ).all()

    my_attempts = db.scalars(
        select(HskExamAttempt)
        .where(HskExamAttempt.user_id == current_user.id)
        .order_by(desc(HskExamAttempt.created_at))
    ).all()

    by_exam: dict[int, list[HskExamAttempt]] = {}
    for att in my_attempts:
        by_exam.setdefault(att.exam_id, []).append(att)

    items = []
    for ex in exams:
        payload = _load_payload(ex)
        qs = payload["questions"]
        has_listening = any(q.get("section") == "listening" for q in qs)
        has_reading = any(q.get("section") == "reading" for q in qs)
        skills = [s for s, ok in [("Nghe", has_listening), ("Đọc", has_reading)] if ok] or ["Tổng hợp"]

        atts = by_exam.get(ex.id, [])
        best_score = max((a.total_score for a in atts), default=None)
        best_passed = any(a.passed for a in atts)
        latest_attempt_id = atts[0].id if atts else None

        items.append(
            {
                "id": ex.id,
                "code": ex.code,
                "title": ex.title,
                "level": ex.level,
                "standard_version": ex.standard_version,
                "description": ex.description or "",
                "duration_minutes": ex.duration_minutes,
                "total_score": ex.total_score,
                "passing_score": ex.passing_score,
                "question_count": len(qs) or ex.question_count,
                "has_official_audio": _audio_url_for(ex) is not None,
                "skills": skills,
                "attempt_count": len(atts),
                "best_score": best_score,
                "best_passed": best_passed,
                "latest_attempt_id": latest_attempt_id,
                "created_at": _iso(ex.created_at),
            }
        )

    passed_exams = sum(1 for it in items if it["best_passed"])
    highest_score = max((it["best_score"] for it in items if it["best_score"] is not None), default=0)

    return {
        "summary": {
            "total_exams": len(items),
            "attempted_exams": sum(1 for it in items if it["attempt_count"] > 0),
            "passed_exams": passed_exams,
            "highest_score": highest_score,
        },
        "exams": items,
    }


@student_router.get("/attempts/{attempt_id}")
def get_exam_attempt_detail(
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    attempt = db.get(HskExamAttempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài làm.")
    is_staff = (current_user.role or "").lower() in ("teacher", "admin")
    if attempt.user_id != current_user.id and not is_staff:
        raise HTTPException(status_code=403, detail="Bạn không có quyền xem bài làm này.")

    exam = db.get(HskExam, attempt.exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Đề thi không còn tồn tại.")

    payload = _load_payload(exam)
    saved_data = json.loads(attempt.answers_json or "{}")
    user_answers: dict[str, str] = saved_data.get("answers", saved_data if isinstance(saved_data, dict) else {})
    flagged: list[int] = saved_data.get("flagged", []) if isinstance(saved_data, dict) else []

    return _build_graded_response(exam, payload, attempt, user_answers, flagged)


@student_router.get("/{exam_id}")
def get_exam_paper(
    exam_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exam = db.get(HskExam, exam_id)
    is_staff = (current_user.role or "").lower() in ("teacher", "admin")
    if not exam or (not exam.is_published and not is_staff):
        raise HTTPException(status_code=404, detail="Đề thi chưa được mở hoặc không tồn tại.")

    payload = _load_payload(exam)
    safe_questions = []
    for q in payload["questions"]:
        sec = q.get("section", "reading")
        # For exams WITHOUT an MP3 file, expose listening sentence text ONLY as TTS prompt text
        # so the built-in neural reader can speak the listening question without revealing the answer.
        tts_text = ""
        if sec == "listening" and not _audio_url_for(exam):
            tts_text = q.get("transcript_hanzi") or ""
        safe_questions.append(
            {
                "number": q.get("number"),
                "section": sec,
                "part": q.get("part", 1),
                "part_title": q.get("part_title", ""),
                "kind": q.get("kind", "choice_text"),
                "bank_key": q.get("bank_key"),
                "image_url": q.get("image_url"),
                "prompt_hanzi": q.get("prompt_hanzi", ""),
                "prompt_pinyin": q.get("prompt_pinyin", ""),
                "options": q.get("options", []),
                "tts_listening_text": tts_text,
            }
        )

    return {
        "id": exam.id,
        "code": exam.code,
        "title": exam.title,
        "level": exam.level,
        "standard_version": exam.standard_version,
        "description": exam.description or "",
        "duration_minutes": exam.duration_minutes,
        "total_score": exam.total_score,
        "passing_score": exam.passing_score,
        "question_count": len(safe_questions),
        "audio_url": _audio_url_for(exam),
        "is_published": exam.is_published,
        "shared_banks": payload["shared_banks"],
        "questions": safe_questions,
    }


def _normalize_ans(val: str | None) -> str:
    if not val:
        return ""
    s = str(val).strip().upper()
    if s in ("✓", "✔", "TRUE", "T", "ĐÚNG"):
        return "√"
    if s in ("✕", "✖", "✗", "X", "FALSE", "F_TF", "SAI"):
        return "×"
    return s


def _build_graded_response(
    exam: HskExam,
    payload: dict[str, Any],
    attempt: HskExamAttempt,
    user_answers: dict[str, str],
    flagged: list[int],
) -> dict[str, Any]:
    review_questions = []
    part_stats: dict[str, dict[str, Any]] = {}

    for q in payload["questions"]:
        qno = int(q.get("number", 0))
        sec = q.get("section", "reading")
        user_choice = _normalize_ans(user_answers.get(str(qno)))
        correct_ans = _normalize_ans(q.get("correct_answer"))
        is_correct = bool(user_choice and user_choice == correct_ans)

        pkey = f"{sec}_p{q.get('part', 1)}"
        if pkey not in part_stats:
            part_stats[pkey] = {
                "section": sec,
                "part": q.get("part", 1),
                "part_title": q.get("part_title", ""),
                "correct": 0,
                "total": 0,
            }
        part_stats[pkey]["total"] += 1
        if is_correct:
            part_stats[pkey]["correct"] += 1

        review_questions.append(
            {
                **q,
                "user_answer": user_choice or None,
                "correct_answer": correct_ans,
                "is_correct": is_correct,
                "is_flagged": qno in flagged,
            }
        )

    return {
        "attempt_id": attempt.id,
        "exam": {
            "id": exam.id,
            "code": exam.code,
            "title": exam.title,
            "level": exam.level,
            "standard_version": exam.standard_version,
            "duration_minutes": exam.duration_minutes,
            "total_score": exam.total_score,
            "passing_score": exam.passing_score,
            "audio_url": _audio_url_for(exam),
        },
        "result": {
            "listening_score": attempt.listening_score,
            "reading_score": attempt.reading_score,
            "total_score": attempt.total_score,
            "passed": attempt.passed,
            "correct_count": attempt.correct_count,
            "total_questions": attempt.total_questions,
            "duration_seconds": attempt.duration_seconds,
            "coins_awarded": attempt.coins_awarded,
            "submitted_at": _iso(attempt.created_at),
            "part_breakdown": list(part_stats.values()),
        },
        "shared_banks": payload["shared_banks"],
        "questions": review_questions,
    }


@student_router.post("/{exam_id}/submit")
def submit_exam(
    exam_id: int,
    body: SubmitExamRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exam = db.get(HskExam, exam_id)
    is_staff = (current_user.role or "").lower() in ("teacher", "admin")
    if not exam or (not exam.is_published and not is_staff):
        raise HTTPException(status_code=404, detail="Đề thi không khả dụng.")

    payload = _load_payload(exam)
    questions = payload["questions"]
    if not questions:
        raise HTTPException(status_code=400, detail="Đề thi chưa có câu hỏi.")

    listen_qs = [q for q in questions if q.get("section") == "listening"]
    read_qs = [q for q in questions if q.get("section") != "listening"]

    listen_correct = sum(
        1
        for q in listen_qs
        if _normalize_ans(body.answers.get(str(q.get("number"))))
        == _normalize_ans(q.get("correct_answer"))
    )
    read_correct = sum(
        1
        for q in read_qs
        if _normalize_ans(body.answers.get(str(q.get("number"))))
        == _normalize_ans(q.get("correct_answer"))
    )

    half_max = exam.total_score // 2
    if listen_qs and read_qs:
        listening_score = round(half_max * listen_correct / len(listen_qs))
        reading_score = round((exam.total_score - half_max) * read_correct / len(read_qs))
    elif listen_qs:
        listening_score = round(exam.total_score * listen_correct / len(listen_qs))
        reading_score = 0
    else:
        listening_score = 0
        reading_score = round(exam.total_score * read_correct / max(1, len(read_qs)))

    total_score = listening_score + reading_score
    passed = total_score >= exam.passing_score
    correct_count = listen_correct + read_correct

    # Award Koala coins (prevent infinite zero-effort farming: reward meaningful attempt)
    prior_passed = db.scalar(
        select(HskExamAttempt.id)
        .where(
            HskExamAttempt.user_id == current_user.id,
            HskExamAttempt.exam_id == exam.id,
            HskExamAttempt.passed.is_(True),
        )
        .limit(1)
    )
    coins_awarded = 0
    if correct_count > 0:
        if passed and not prior_passed:
            coins_awarded = 60
        elif passed:
            coins_awarded = 20
        else:
            coins_awarded = 15

        gam = db.scalar(
            select(UserGamification)
            .where(UserGamification.user_id == current_user.id)
            .with_for_update()
        )
        if gam is None:
            gam = UserGamification(user_id=current_user.id)
            db.add(gam)
            db.flush()
        gam.coins = (gam.coins or 0) + coins_awarded
        gam.weekly_coins = (gam.weekly_coins or 0) + coins_awarded

    attempt = HskExamAttempt(
        exam_id=exam.id,
        user_id=current_user.id,
        listening_score=listening_score,
        reading_score=reading_score,
        total_score=total_score,
        passed=passed,
        correct_count=correct_count,
        total_questions=len(questions),
        duration_seconds=body.duration_seconds,
        coins_awarded=coins_awarded,
        answers_json=json.dumps(
            {"answers": body.answers, "flagged": body.flagged}, ensure_ascii=False
        ),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return _build_graded_response(exam, payload, attempt, body.answers, body.flagged)


# ---------------------------------------------------------------------------
# TEACHER ENDPOINTS (Exam Management, Hanban PDF+MP3 Auto-Importer, Analytics)
# ---------------------------------------------------------------------------
@teacher_router.get("")
def teacher_list_exams(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exams = db.scalars(select(HskExam).order_by(desc(HskExam.updated_at), desc(HskExam.id))).all()
    attempts = db.scalars(select(HskExamAttempt).order_by(desc(HskExamAttempt.created_at))).all()

    by_exam: dict[int, list[HskExamAttempt]] = {}
    for att in attempts:
        by_exam.setdefault(att.exam_id, []).append(att)

    out = []
    for ex in exams:
        payload = _load_payload(ex)
        atts = by_exam.get(ex.id, [])
        avg_score = round(sum(a.total_score for a in atts) / len(atts), 1) if atts else None
        pass_count = sum(1 for a in atts if a.passed)
        out.append(
            {
                "id": ex.id,
                "code": ex.code,
                "title": ex.title,
                "level": ex.level,
                "standard_version": ex.standard_version,
                "description": ex.description or "",
                "duration_minutes": ex.duration_minutes,
                "total_score": ex.total_score,
                "passing_score": ex.passing_score,
                "question_count": len(payload["questions"]) or ex.question_count,
                "audio_url": _audio_url_for(ex),
                "is_published": ex.is_published,
                "attempt_count": len(atts),
                "pass_count": pass_count,
                "avg_score": avg_score,
                "warnings": payload.get("warnings", []),
                "updated_at": _iso(ex.updated_at),
            }
        )
    return {"exams": out}


@teacher_router.get("/{exam_id}")
def teacher_get_exam_detail(
    exam_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam = db.get(HskExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi.")

    payload = _load_payload(exam)
    rows = db.execute(
        select(HskExamAttempt, User.full_name, User.email)
        .join(User, User.id == HskExamAttempt.user_id)
        .where(HskExamAttempt.exam_id == exam.id)
        .order_by(desc(HskExamAttempt.created_at))
        .limit(50)
    ).all()

    recent_attempts = [
        {
            "id": att.id,
            "student_name": full_name or email,
            "student_email": email,
            "listening_score": att.listening_score,
            "reading_score": att.reading_score,
            "total_score": att.total_score,
            "passed": att.passed,
            "correct_count": att.correct_count,
            "total_questions": att.total_questions,
            "duration_seconds": att.duration_seconds,
            "submitted_at": _iso(att.created_at),
        }
        for att, full_name, email in rows
    ]

    return {
        "id": exam.id,
        "code": exam.code,
        "title": exam.title,
        "level": exam.level,
        "standard_version": exam.standard_version,
        "description": exam.description or "",
        "duration_minutes": exam.duration_minutes,
        "total_score": exam.total_score,
        "passing_score": exam.passing_score,
        "question_count": len(payload["questions"]),
        "audio_filename": exam.audio_filename,
        "audio_url": _audio_url_for(exam),
        "is_published": exam.is_published,
        "shared_banks": payload["shared_banks"],
        "questions": payload["questions"],
        "warnings": payload.get("warnings", []),
        "recent_attempts": recent_attempts,
    }


def _unique_exam_code(db: Session, requested: str | None, level: str) -> str:
    base = sanitize_exam_code(requested or f"{level.replace(' ', '')}_{uuid4().hex[:6]}")
    candidate = base
    n = 2
    while db.scalar(select(HskExam.id).where(HskExam.code == candidate)) is not None:
        candidate = f"{base[:56]}_{n}"
        n += 1
    return candidate


@teacher_router.post("/import-pdf")
async def teacher_import_hanban_pdf(
    title: str = Form(...),
    level: str = Form("HSK 1"),
    standard_version: str = Form("HSK 2.0"),
    code: str = Form(""),
    description: str = Form(""),
    duration_minutes: int = Form(40),
    passing_score: int = Form(120),
    exam_pdf: UploadFile = File(...),
    audio_file: UploadFile | None = File(default=None),
    answer_pdf: UploadFile | None = File(default=None),
    transcript_pdf: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    if not (exam_pdf.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Vui lòng tải lên tệp Đề thi định dạng .pdf.")

    exam_code = _unique_exam_code(db, code or Path(exam_pdf.filename or "HSK").stem, level)
    exam_pdf_bytes = await exam_pdf.read()
    if not exam_pdf_bytes or len(exam_pdf_bytes) > 40 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Tệp PDF đề thi rỗng hoặc vượt quá 40MB.")

    ans_bytes = await answer_pdf.read() if answer_pdf and answer_pdf.filename else None
    trans_bytes = await transcript_pdf.read() if transcript_pdf and transcript_pdf.filename else None

    extracted = import_hanban_exam_package(
        code=exam_code,
        level=level,
        exam_pdf_bytes=exam_pdf_bytes,
        answer_pdf_bytes=ans_bytes,
        transcript_pdf_bytes=trans_bytes,
    )

    audio_filename: str | None = None
    if audio_file and audio_file.filename:
        ext = Path(audio_file.filename).suffix.lower()
        if ext not in (".mp3", ".wav", ".m4a", ".ogg"):
            raise HTTPException(status_code=400, detail="Tệp âm thanh chỉ hỗ trợ .mp3, .wav, .m4a, .ogg.")
        audio_bytes = await audio_file.read()
        if audio_bytes:
            audio_filename = f"listening{ext}"
            target_dir = EXAMS_STORAGE_ROOT / exam_code
            target_dir.mkdir(parents=True, exist_ok=True)
            (target_dir / audio_filename).write_bytes(audio_bytes)

    payload = {
        "shared_banks": extracted["shared_banks"],
        "questions": extracted["questions"],
        "warnings": extracted["warnings"],
    }

    exam = HskExam(
        code=exam_code,
        title=title.strip(),
        level=level.strip(),
        standard_version=standard_version.strip(),
        description=description.strip() or f"Đề thi {level} được bóc tách từ tệp {exam_pdf.filename}.",
        duration_minutes=max(5, min(180, duration_minutes)),
        total_score=200,
        passing_score=max(10, min(200, passing_score)),
        question_count=len(extracted["questions"]),
        audio_filename=audio_filename,
        payload_json=json.dumps(payload, ensure_ascii=False),
        is_published=False,
        created_by=current_user.id,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)

    return {
        "id": exam.id,
        "code": exam.code,
        "title": exam.title,
        "question_count": exam.question_count,
        "answers_found": extracted["answers_found"],
        "warnings": extracted["warnings"],
        "message": f"Đã bóc tách đề thi '{exam.title}' ({exam.question_count} câu) ở chế độ Bản nháp.",
    }


@teacher_router.post("")
def teacher_create_custom_exam(
    body: SaveExamRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam_code = _unique_exam_code(db, body.code, body.level)
    questions = body.questions or [
        {
            "number": 1,
            "section": "listening",
            "part": 1,
            "part_title": "Phần 1 · Nghe hiểu",
            "kind": "choice_text",
            "prompt_hanzi": "Câu hỏi 1",
            "prompt_pinyin": "",
            "options": [
                {"label": "A", "hanzi": "Đáp án A", "pinyin": ""},
                {"label": "B", "hanzi": "Đáp án B", "pinyin": ""},
                {"label": "C", "hanzi": "Đáp án C", "pinyin": ""},
            ],
            "correct_answer": "A",
            "transcript_hanzi": "你好！",
            "transcript_pinyin": "Nǐ hǎo!",
            "explanation_vi": "",
            "vocab_notes": [],
        },
        {
            "number": 2,
            "section": "reading",
            "part": 1,
            "part_title": "Phần 2 · Đọc hiểu",
            "kind": "choice_text",
            "prompt_hanzi": "你好，认识你很（   ）。",
            "prompt_pinyin": "Nǐ hǎo, rènshi nǐ hěn (   ).",
            "options": [
                {"label": "A", "hanzi": "高兴", "pinyin": "gāoxìng"},
                {"label": "B", "hanzi": "医院", "pinyin": "yīyuàn"},
                {"label": "C", "hanzi": "桌子", "pinyin": "zhuōzi"},
            ],
            "correct_answer": "A",
            "explanation_vi": "'认识你很高兴' — Rất vui được làm quen với bạn.",
            "vocab_notes": [],
        },
    ]
    payload = {"shared_banks": body.shared_banks, "questions": questions, "warnings": []}
    exam = HskExam(
        code=exam_code,
        title=body.title.strip(),
        level=body.level.strip(),
        standard_version=body.standard_version.strip(),
        description=body.description.strip(),
        duration_minutes=body.duration_minutes,
        total_score=body.total_score,
        passing_score=body.passing_score,
        question_count=len(questions),
        payload_json=json.dumps(payload, ensure_ascii=False),
        is_published=False,
        created_by=current_user.id,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return {"id": exam.id, "code": exam.code, "message": "Đã tạo đề thi nháp mới."}


@teacher_router.put("/{exam_id}")
def teacher_update_exam(
    exam_id: int,
    body: SaveExamRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam = db.get(HskExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi.")

    numbered_questions = []
    for idx, q in enumerate(body.questions, start=1):
        numbered_questions.append({**q, "number": int(q.get("number") or idx)})

    exam.title = body.title.strip()
    exam.level = body.level.strip()
    exam.standard_version = body.standard_version.strip()
    exam.description = body.description.strip()
    exam.duration_minutes = body.duration_minutes
    exam.total_score = body.total_score
    exam.passing_score = body.passing_score
    exam.question_count = len(numbered_questions)
    exam.payload_json = json.dumps(
        {"shared_banks": body.shared_banks, "questions": numbered_questions, "warnings": []},
        ensure_ascii=False,
    )
    db.commit()
    return {"id": exam.id, "question_count": exam.question_count, "message": "Đã lưu toàn bộ nội dung đề thi."}


@teacher_router.post("/{exam_id}/upload-audio")
async def teacher_upload_exam_audio(
    exam_id: int,
    audio_file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam = db.get(HskExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi.")

    ext = Path(audio_file.filename or "").suffix.lower()
    if ext not in (".mp3", ".wav", ".m4a", ".ogg"):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ tệp âm thanh .mp3, .wav, .m4a, .ogg.")
    data = await audio_file.read()
    if not data or len(data) > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Tệp âm thanh rỗng hoặc vượt quá 50MB.")

    fname = f"listening_{uuid4().hex[:6]}{ext}"
    exam_dir = EXAMS_STORAGE_ROOT / exam.code
    exam_dir.mkdir(parents=True, exist_ok=True)
    (exam_dir / fname).write_bytes(data)

    exam.audio_filename = fname
    db.commit()
    return {"audio_url": _audio_url_for(exam), "message": "Đã cập nhật tệp nghe cho đề thi."}


@teacher_router.post("/{exam_id}/upload-image")
async def teacher_upload_exam_image(
    exam_id: int,
    image_file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam = db.get(HskExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi.")

    ext = Path(image_file.filename or "").suffix.lower()
    if ext not in (".jpg", ".jpeg", ".png", ".webp"):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ ảnh .jpg, .png, .webp.")
    data = await image_file.read()
    if not data or len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Tệp ảnh rỗng hoặc vượt quá 10MB.")

    fname = f"custom_{uuid4().hex[:8]}{ext}"
    img_dir = EXAMS_STORAGE_ROOT / exam.code / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    (img_dir / fname).write_bytes(data)

    return {"image_url": f"/exams/media/{exam.code}/images/{fname}"}


@teacher_router.post("/{exam_id}/toggle-publish")
def teacher_toggle_publish_exam(
    exam_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam = db.get(HskExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi.")

    exam.is_published = not exam.is_published
    if exam.is_published:
        db.add(
            TeacherAnnouncement(
                author_id=current_user.id,
                author_name=current_user.full_name or "Giảng viên",
                title=f"📝 Đề thi mới: {exam.title}",
                message=(
                    f"Giảng viên vừa mở đề thi {exam.level} ({exam.question_count} câu · "
                    f"{exam.duration_minutes} phút). Vào Phòng thi HSK thử sức ngay!"
                ),
                action_url=f"/exams/{exam.id}",
                action_label="Vào thi ngay",
            )
        )
    db.commit()
    return {
        "id": exam.id,
        "is_published": exam.is_published,
        "message": (
            f"Đã xuất bản đề thi '{exam.title}' và gửi thông báo tới học viên!"
            if exam.is_published
            else f"Đã chuyển '{exam.title}' về chế độ Bản nháp."
        ),
    }


@teacher_router.delete("/{exam_id}")
def teacher_delete_exam(
    exam_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    exam = db.get(HskExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi.")
    title = exam.title
    db.delete(exam)
    db.commit()
    return {"message": f"Đã xóa đề thi '{title}'."}
