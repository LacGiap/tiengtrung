"""Teacher-only page inspection and UNPUBLISHED Gemini extraction drafts.

Security invariant: this router NEVER writes Course, Lesson, Vocabulary,
GrammarPoint, Exercise, or LessonSection and has no publish endpoint.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.lesson import Lesson
from app.models.textbook_extraction_draft import TextbookExtractionDraft
from app.models.textbook_material import TextbookMaterial
from app.models.user import User
from app.routers.teacher_materials import _material_file, require_textbook_teacher
from app.services.textbook_page_extractor import (
    MAX_PAGES_PER_REQUEST,
    extract_as_draft,
    render_jpeg,
    validate_draft,
)

router = APIRouter(prefix="/teacher/materials", tags=["Giáo viên - Trích xuất giáo trình"])


class ExtractRequest(BaseModel):
    lesson_id: int = Field(gt=0)
    page_start: int = Field(ge=1)
    page_end: int = Field(ge=1)


class DraftUpdateRequest(BaseModel):
    content: dict


class MaterialInfo(BaseModel):
    id: int
    course_id: int
    original_filename: str
    page_count: int


class DraftSummary(BaseModel):
    id: int
    material_id: int
    lesson_id: int
    page_start: int
    page_end: int
    status: str
    model_name: str
    edited: bool
    created_at: datetime | None
    updated_at: datetime | None


class DraftDetail(DraftSummary):
    content: dict


def _get_material(db: Session, material_id: int) -> TextbookMaterial:
    material = db.get(TextbookMaterial, material_id)
    if not material:
        raise HTTPException(404, "Không tìm thấy giáo trình PDF.")
    return material


def _get_draft(db: Session, material_id: int, draft_id: int) -> TextbookExtractionDraft:
    draft = db.get(TextbookExtractionDraft, draft_id)
    if not draft or draft.material_id != material_id:
        raise HTTPException(404, "Không tìm thấy bản nháp trích xuất.")
    return draft


def _summary(draft: TextbookExtractionDraft) -> dict:
    return {
        "id": draft.id,
        "material_id": draft.material_id,
        "lesson_id": draft.lesson_id,
        "page_start": draft.page_start,
        "page_end": draft.page_end,
        "status": draft.status,
        "model_name": draft.model_name,
        "edited": draft.teacher_edited_data is not None,
        "created_at": draft.created_at,
        "updated_at": draft.updated_at,
    }


def _detail(draft: TextbookExtractionDraft) -> dict:
    return {**_summary(draft), "content": draft.teacher_edited_data if draft.teacher_edited_data is not None else draft.extracted_data}


@router.get("/{material_id}/info", response_model=MaterialInfo)
def get_material_info(
    material_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = _get_material(db, material_id)
    return MaterialInfo(
        id=material.id,
        course_id=material.course_id,
        original_filename=material.original_filename,
        page_count=material.page_count,
    )


@router.get("/{material_id}/pages/{page_number}/preview")
def preview_material_page(
    material_id: int,
    page_number: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = _get_material(db, material_id)
    if not 1 <= page_number <= material.page_count:
        raise HTTPException(400, "Số trang ngoài phạm vi PDF.")
    try:
        image = render_jpeg(_material_file(material), page_number)
    except Exception as error:
        raise HTTPException(422, "Không thể hiển thị trang PDF này.") from error
    return Response(
        image,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/{material_id}/drafts", response_model=list[DraftSummary])
def list_material_drafts(
    material_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    _get_material(db, material_id)
    drafts = db.scalars(
        select(TextbookExtractionDraft)
        .where(TextbookExtractionDraft.material_id == material_id)
        .order_by(TextbookExtractionDraft.id.desc())
        .limit(100)
    ).all()
    return [_summary(draft) for draft in drafts]


@router.get("/{material_id}/drafts/{draft_id}", response_model=DraftDetail)
def get_material_draft(
    material_id: int,
    draft_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    _get_material(db, material_id)
    return _detail(_get_draft(db, material_id, draft_id))


@router.post("/{material_id}/extract", response_model=DraftDetail, status_code=status.HTTP_201_CREATED)
def extract_material_pages(
    material_id: int,
    payload: ExtractRequest,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = _get_material(db, material_id)
    if payload.page_start > payload.page_end or payload.page_end > material.page_count:
        raise HTTPException(400, "Phạm vi trang PDF không hợp lệ.")
    if payload.page_end - payload.page_start + 1 > MAX_PAGES_PER_REQUEST:
        raise HTTPException(400, f"Chỉ trích xuất tối đa {MAX_PAGES_PER_REQUEST} trang liên tiếp mỗi lượt.")

    lesson = db.get(Lesson, payload.lesson_id)
    if not lesson or lesson.course_id != material.course_id:
        raise HTTPException(400, "Bài học không thuộc khóa học của giáo trình này.")

    # Reuse drafts with same lesson/page range to avoid duplicate Gemini costs.
    existing = db.scalar(
        select(TextbookExtractionDraft)
        .where(
            TextbookExtractionDraft.material_id == material_id,
            TextbookExtractionDraft.lesson_id == payload.lesson_id,
            TextbookExtractionDraft.page_start == payload.page_start,
            TextbookExtractionDraft.page_end == payload.page_end,
        )
        .order_by(TextbookExtractionDraft.id.desc())
        .limit(1)
    )
    if existing:
        return _detail(existing)

    try:
        model_name, extracted = extract_as_draft(
            _material_file(material), payload.page_start, payload.page_end, lesson.title,
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    except RuntimeError as error:
        raise HTTPException(503, str(error)) from error

    draft = TextbookExtractionDraft(
        material_id=material_id,
        lesson_id=payload.lesson_id,
        created_by_id=current_user.id,
        page_start=payload.page_start,
        page_end=payload.page_end,
        model_name=model_name,
        status="draft",
        extracted_data=extracted,
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return _detail(draft)


@router.put("/{material_id}/drafts/{draft_id}", response_model=DraftDetail)
def save_teacher_draft_edits(
    material_id: int,
    draft_id: int,
    payload: DraftUpdateRequest,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    _get_material(db, material_id)
    draft = _get_draft(db, material_id, draft_id)
    if draft.status != "draft":
        raise HTTPException(409, "Bản nháp đã được Teacher xác nhận nhập, không thể chỉnh sửa nữa.")
    try:
        checked = validate_draft(payload.content, draft.page_start, draft.page_end)
    except ValueError as error:
        raise HTTPException(422, f"Dữ liệu bản nháp không hợp lệ: {error}") from error
    draft.teacher_edited_data = checked
    # Updating a draft NEVER sets Lesson.is_published or modifies lesson content.
    draft.status = "draft"
    db.commit()
    db.refresh(draft)
    return _detail(draft)
