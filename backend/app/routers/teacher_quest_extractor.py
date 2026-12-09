"""Section image uploads, media serving, bulk exercise saving, and AI textbook quest extraction."""
from __future__ import annotations

import re
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.permissions import require_teacher
from app.db.database import get_db
from app.models.exercise import Exercise
from app.models.lesson import Lesson
from app.models.lesson_content import LessonSection
from app.models.textbook_material import TextbookMaterial
from app.models.user import User
from app.models.vocabulary import Vocabulary
from app.routers.teacher_materials import _material_file
from app.services.exercise_grading import normalize_and_validate_exercise
from app.services.smart_pdf_extractor import (
    SmartExtractionError,
    parse_page_selection,
    render_smart_jpeg,
)
from app.services.textbook_quest_extractor import extract_quests_from_images

router = APIRouter(tags=["Giáo viên - Ảnh bài khóa & Trích xuất bài tập"])

IMAGE_STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage" / "lesson_images"
ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
SAFE_FILENAME_RE = re.compile(r"^[0-9a-f]{32}\.(png|jpg|jpeg|webp|gif)$")
MAX_IMAGE_BYTES = 10 * 1024 * 1024


class SectionImageUrlRequest(BaseModel):
    image_url: str | None = Field(default=None, max_length=2000)


class BulkExerciseItem(BaseModel):
    exercise_type: str = Field(default="multiple_choice", min_length=1, max_length=50)
    question: str = Field(min_length=1, max_length=3000)
    options: list[str] = Field(min_length=2, max_length=20)
    correct_answer: str = Field(min_length=1, max_length=3000)
    explanation_vi: str | None = Field(default=None, max_length=3000)


class BulkExerciseSaveRequest(BaseModel):
    mode: str = Field(default="append", pattern=r"^(append|replace)$")
    exercises: list[BulkExerciseItem] = Field(min_length=1, max_length=60)


class ExtractQuestsFromPdfRequest(BaseModel):
    material_id: int = Field(gt=0)
    pages: str = Field(min_length=1, max_length=100)
    hint: str | None = Field(default=None, max_length=1000)


def _build_lesson_context(db: Session, lesson: Lesson) -> str:
    vocabs = db.scalars(
        select(Vocabulary).where(Vocabulary.lesson_id == lesson.id).order_by(Vocabulary.order_index)
    ).all()
    sections = db.scalars(
        select(LessonSection)
        .options(selectinload(LessonSection.lines))
        .where(LessonSection.lesson_id == lesson.id)
        .order_by(LessonSection.order_index)
    ).all()
    parts = [f"Bài {lesson.lesson_number}: {lesson.title}"]
    if vocabs:
        words = ", ".join(f"{v.hanzi} ({v.pinyin}: {v.meaning_vi})" for v in vocabs[:35])
        parts.append(f"Từ mới: {words}")
    for sec in sections[:5]:
        lines_text = " | ".join(
            f"{(ln.speaker + ': ') if ln.speaker else ''}{ln.hanzi}"
            for ln in sec.lines[:12]
        )
        if lines_text:
            parts.append(f"{sec.title or 'Bài khóa'}: {lines_text}")
    return "\n".join(parts)


@router.get("/media/lesson-images/{filename}")
def serve_lesson_image(filename: str):
    if not SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=404, detail="Không tìm thấy ảnh.")
    path = IMAGE_STORAGE_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Không tìm thấy ảnh.")
    return FileResponse(
        path,
        headers={"Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/teacher/lesson-sections/{section_id}/image")
async def upload_section_image(
    section_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    section = db.get(LessonSection, section_id)
    if section is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy phần bài khóa.")

    ext = Path(file.filename or "image.png").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ ảnh PNG, JPG, JPEG, WEBP hoặc GIF.")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Tệp ảnh rỗng.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="Ảnh vượt quá dung lượng tối đa 10 MB.")

    IMAGE_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid4().hex}{ext}"
    (IMAGE_STORAGE_DIR / stored_name).write_bytes(data)

    # Clean up old locally stored image if replacing
    old_url = section.image_url or ""
    if old_url.startswith("/media/lesson-images/"):
        old_name = old_url.rsplit("/", 1)[-1]
        if SAFE_FILENAME_RE.match(old_name):
            old_path = IMAGE_STORAGE_DIR / old_name
            if old_path.is_file():
                try:
                    old_path.unlink()
                except OSError:
                    pass

    section.image_url = f"/media/lesson-images/{stored_name}"
    db.commit()
    db.refresh(section)
    return {
        "message": "Đã tải ảnh minh họa cho bài khóa.",
        "section_id": section.id,
        "image_url": section.image_url,
    }


@router.put("/teacher/lesson-sections/{section_id}/image-url")
def set_section_image_url(
    section_id: int,
    payload: SectionImageUrlRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    section = db.get(LessonSection, section_id)
    if section is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy phần bài khóa.")

    cleaned = (payload.image_url or "").strip()
    if cleaned and not (
        cleaned.startswith("http://")
        or cleaned.startswith("https://")
        or cleaned.startswith("/media/lesson-images/")
    ):
        raise HTTPException(status_code=400, detail="Đường dẫn ảnh phải bắt đầu bằng http://, https:// hoặc ảnh đã tải lên.")

    section.image_url = cleaned or None
    db.commit()
    db.refresh(section)
    return {
        "message": "Đã cập nhật ảnh bài khóa." if section.image_url else "Đã gỡ ảnh bài khóa.",
        "section_id": section.id,
        "image_url": section.image_url,
    }


@router.post("/teacher/lessons/{lesson_id}/exercises/bulk", status_code=status.HTTP_201_CREATED)
def bulk_save_teacher_exercises(
    lesson_id: int,
    payload: BulkExerciseSaveRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")

    normalized_items: list[tuple[str, str, list[str], str, str | None]] = []
    for item in payload.exercises:
        etype, opts, ans = normalize_and_validate_exercise(
            item.exercise_type,
            item.question,
            item.options,
            item.correct_answer,
        )
        normalized_items.append((
            etype,
            item.question.strip(),
            opts,
            ans,
            item.explanation_vi.strip() if item.explanation_vi and item.explanation_vi.strip() else None,
        ))

    if payload.mode == "replace":
        for old in db.scalars(select(Exercise).where(Exercise.lesson_id == lesson_id)).all():
            db.delete(old)
        db.flush()
        start_order = 1
    else:
        max_order = db.scalar(select(func.max(Exercise.order_index)).where(Exercise.lesson_id == lesson_id)) or 0
        start_order = max_order + 1

    created: list[Exercise] = []
    for idx, (etype, q, opts, ans, exp) in enumerate(normalized_items):
        ex = Exercise(
            lesson_id=lesson_id,
            exercise_type=etype,
            question=q,
            options=opts,
            correct_answer=ans,
            explanation_vi=exp,
            order_index=start_order + idx,
        )
        db.add(ex)
        created.append(ex)

    db.commit()
    for ex in created:
        db.refresh(ex)

    return {
        "message": f"Đã lưu {len(created)} bài tập vào bài học ({'thay thế toàn bộ' if payload.mode == 'replace' else 'thêm mới'}).",
        "count": len(created),
        "exercises": [
            {
                "id": ex.id,
                "exercise_type": ex.exercise_type,
                "question": ex.question,
                "options": ex.options,
                "correct_answer": ex.correct_answer,
                "explanation_vi": ex.explanation_vi,
                "order_index": ex.order_index,
            }
            for ex in created
        ],
    }


@router.post("/teacher/lessons/{lesson_id}/extract-quests/upload")
async def extract_quests_from_uploaded_images(
    lesson_id: int,
    files: list[UploadFile] = File(...),
    hint: str = Form(default=""),
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")
    if not files or len(files) > 5:
        raise HTTPException(status_code=400, detail="Vui lòng tải từ 1 đến 5 ảnh trang bài tập mỗi lần trích xuất.")

    images: list[tuple[bytes, str]] = []
    for up in files:
        ext = Path(up.filename or "page.jpg").suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTS:
            raise HTTPException(status_code=400, detail=f"Tệp '{up.filename}' không phải ảnh PNG/JPG/WEBP.")
        raw = await up.read()
        if not raw or len(raw) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=400, detail=f"Ảnh '{up.filename}' không hợp lệ hoặc vượt quá 10 MB.")
        mime = up.content_type if (up.content_type or "").startswith("image/") else "image/jpeg"
        images.append((raw, mime))

    context = _build_lesson_context(db, lesson)
    try:
        result = extract_quests_from_images(images, lesson_context=context, teacher_hint=hint)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return result


@router.post("/teacher/lessons/{lesson_id}/extract-quests/from-pdf")
def extract_quests_from_pdf_pages(
    lesson_id: int,
    payload: ExtractQuestsFromPdfRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")
    material = db.get(TextbookMaterial, payload.material_id)
    if material is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu PDF.")

    try:
        pdf_path = _material_file(material)
        pages = parse_page_selection(payload.pages, material.page_count)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if len(pages) > 5:
        raise HTTPException(status_code=422, detail="Mỗi lần trích xuất bài tập tối đa 5 trang PDF để AI đọc chính xác nhất.")

    images: list[tuple[bytes, str]] = []
    for p in pages:
        try:
            images.append((render_smart_jpeg(pdf_path, p, scale=1.6), "image/jpeg"))
        except SmartExtractionError as exc:
            raise HTTPException(status_code=exc.status_code, detail=f"Trang {p}: {exc}") from exc

    context = _build_lesson_context(db, lesson)
    try:
        result = extract_quests_from_images(images, lesson_context=context, teacher_hint=payload.hint or "")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    result["pages"] = pages
    return result
