"""Teacher-only, arbitrary-page PDF drafts. No lesson content writes, no publishing."""
from __future__ import annotations

import json
import threading
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.smart_pdf_draft import SmartPdfDraft
from app.models.textbook_material import TextbookMaterial
from app.models.lesson import Lesson
from app.models.course import Course
from app.models.user import User
from app.routers.teacher_materials import _material_file, require_textbook_teacher
from app.services.smart_pdf_extractor import (
    SmartExtractionError,
    extract_smart_page,
    format_page_spec,
    group_extracted_pages,
    normalize_page,
    parse_page_selection,
)

router = APIRouter(prefix="/teacher/materials", tags=["Giáo viên - Trích xuất PDF thông minh"])

# Process-wide in-flight claim registry preventing concurrent requests from calling
# Gemini twice for the exact same (job_id, page) before the DB row is updated.
_IN_FLIGHT_LOCK = threading.Lock()
_IN_FLIGHT_PAGES: set[tuple[int, int]] = set()


class NewJob(BaseModel):
    pages: str = Field(min_length=1, max_length=500)


class ReviewPage(BaseModel):
    content: dict
    confirm_review: bool


class LinkGroup(BaseModel):
    first_page: int = Field(gt=0)
    lesson_id: int = Field(gt=0)


class CreateAndLinkGroup(BaseModel):
    first_page: int = Field(gt=0)
    course_id: int | None = Field(default=None, gt=0)
    lesson_number: int | None = Field(default=None, ge=1, le=999)
    title: str = Field(min_length=1, max_length=200)
    objective: str | None = Field(default=None, max_length=2000)


def _material(db: Session, material_id: int) -> TextbookMaterial:
    material = db.get(TextbookMaterial, material_id)
    if material is None:
        raise HTTPException(404, "Không tìm thấy tài liệu PDF.")
    _material_file(material)
    return material


def _job(db: Session, material_id: int, job_id: int) -> SmartPdfDraft:
    job = db.get(SmartPdfDraft, job_id)
    if job is None or job.material_id != material_id:
        raise HTTPException(404, "Không tìm thấy bản nháp của tài liệu này.")
    return job


def _serialize(job: SmartPdfDraft, full: bool = True) -> dict:
    records = job.page_results or {}
    groups = group_extracted_pages(job.selected_pages, records)
    for group in groups:
        group["linked_lesson_id"] = (job.group_links or {}).get(str(group["first_page"]))
    remaining = [p for p in job.selected_pages if str(p) not in records]
    return {
        "id": job.id, "material_id": job.material_id, "page_spec": job.page_spec,
        "selected_pages": job.selected_pages,
        "completed": len(job.selected_pages) - len(remaining),
        "total": len(job.selected_pages), "next_page": remaining[0] if remaining else None,
        "status": "ready_for_review" if not remaining else "in_progress",
        "last_error": job.last_error,
        "groups": groups,
        "page_results": records if full else {},
        "created_at": job.created_at.isoformat() if job.created_at else None,
    }


@router.get("/{material_id}/smart-jobs")
def list_smart_jobs(material_id: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    _material(db, material_id)
    jobs = db.scalars(select(SmartPdfDraft).where(SmartPdfDraft.material_id == material_id)
        .order_by(SmartPdfDraft.id.desc()).limit(50)).all()
    return [_serialize(job, full=False) for job in jobs]


@router.post("/{material_id}/smart-jobs", status_code=201)
def create_smart_job(material_id: int, payload: NewJob, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    material = _material(db, material_id)
    try:
        pages = parse_page_selection(payload.pages, material.page_count)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    job = SmartPdfDraft(
        material_id=material_id, created_by_id=user.id, page_spec=payload.pages,
        selected_pages=pages, page_results={}, group_links={}, status="draft",
    )
    db.add(job); db.commit(); db.refresh(job)
    return _serialize(job)


@router.get("/{material_id}/smart-jobs/{job_id}")
def get_smart_job(material_id: int, job_id: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    return _serialize(_job(db, material_id, job_id))


def _claim_page_slot(job_id: int, page: int) -> bool:
    with _IN_FLIGHT_LOCK:
        key = (job_id, page)
        if key in _IN_FLIGHT_PAGES:
            return False
        _IN_FLIGHT_PAGES.add(key)
        return True


def _release_page_slot(job_id: int, page: int) -> None:
    with _IN_FLIGHT_LOCK:
        _IN_FLIGHT_PAGES.discard((job_id, page))


def _claim_next_pending_page(db: Session, material_id: int, job_id: int) -> tuple[SmartPdfDraft, int | None]:
    """Atomically read fresh job state under row lock and claim the first non-in-flight pending page."""
    locked = db.scalar(
        select(SmartPdfDraft)
        .where(SmartPdfDraft.id == job_id, SmartPdfDraft.material_id == material_id)
        .with_for_update()
    )
    if not locked:
        raise HTTPException(404, "Không tìm thấy bản nháp trích xuất PDF.")

    results = locked.page_results or {}
    pending = [p for p in (locked.selected_pages or []) if str(p) not in results]
    if not pending:
        db.commit()
        return locked, None

    chosen: int | None = None
    with _IN_FLIGHT_LOCK:
        for candidate in pending:
            key = (job_id, candidate)
            if key not in _IN_FLIGHT_PAGES:
                _IN_FLIGHT_PAGES.add(key)
                chosen = candidate
                break

    # Release DB row lock before running the multi-second Gemini vision call.
    db.commit()

    if chosen is None:
        raise HTTPException(
            409,
            "Các trang còn lại đang được AI trích xuất bởi một yêu cầu khác, vui lòng chờ vài giây rồi thử lại.",
        )
    return locked, chosen


def _extract_single_page(db: Session, material: TextbookMaterial, job_id: int, page: int) -> SmartPdfDraft:
    try:
        try:
            model, content = extract_smart_page(_material_file(material), page)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except SmartExtractionError as exc:
            locked = db.scalar(select(SmartPdfDraft).where(SmartPdfDraft.id == job_id).with_for_update())
            if locked:
                locked.last_error = str(exc)
                db.commit()
            raise HTTPException(exc.status_code, f"Trang {page}: {exc}") from exc
        # Lock and read fresh state to avoid lost updates from concurrent Teacher requests.
        db.expire_all()
        locked = db.scalar(select(SmartPdfDraft).where(SmartPdfDraft.id == job_id).with_for_update())
        records = dict(locked.page_results or {})
        if str(page) not in records:
            records[str(page)] = {"data": content, "model": model, "reviewed": False}
            locked.page_results = records
        locked.last_error = None
        db.commit()
        db.refresh(locked)
        return locked
    finally:
        _release_page_slot(job_id, page)


@router.post("/{material_id}/smart-jobs/{job_id}/extract-next")
def extract_next_page(material_id: int, job_id: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    """Claim one unclaimed pending page before calling Gemini, then commit immediately."""
    material = _material(db, material_id)
    job, chosen_page = _claim_next_pending_page(db, material_id, job_id)
    if chosen_page is None:
        return _serialize(job)
    locked = _extract_single_page(db, material, job_id, chosen_page)
    return _serialize(locked)


@router.post("/{material_id}/smart-jobs/{job_id}/pages/{page}/extract")
def extract_specific_page(material_id: int, job_id: int, page: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    """Extract only one specific page in the draft (so teachers can skip exercise/filler pages)."""
    material = _material(db, material_id)
    locked = db.scalar(
        select(SmartPdfDraft)
        .where(SmartPdfDraft.id == job_id, SmartPdfDraft.material_id == material_id)
        .with_for_update()
    )
    if not locked:
        raise HTTPException(404, "Không tìm thấy bản nháp trích xuất PDF.")
    if page not in (locked.selected_pages or []):
        db.commit()
        raise HTTPException(404, f"Trang {page} không nằm trong bản nháp này.")
    if str(page) in (locked.page_results or {}):
        db.commit()
        return _serialize(locked)
    if not _claim_page_slot(job_id, page):
        db.commit()
        raise HTTPException(409, f"Trang {page} đang được AI trích xuất, vui lòng không gửi trùng yêu cầu.")
    db.commit()
    updated = _extract_single_page(db, material, job_id, page)
    return _serialize(updated)


@router.delete("/{material_id}/smart-jobs/{job_id}/pages/{page}")
def remove_draft_page(material_id: int, job_id: int, page: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    """Remove a single unwanted page (e.g. exercises/cover) from the SmartPDF draft."""
    job = _job(db, material_id, job_id)
    selected = list(job.selected_pages or [])
    if page not in selected:
        raise HTTPException(404, f"Trang {page} không có trong bản nháp này.")
    if len(selected) <= 1:
        raise HTTPException(400, "Bản nháp cần giữ lại ít nhất 1 trang.")
    new_pages = [p for p in selected if p != page]
    records = dict(job.page_results or {})
    records.pop(str(page), None)
    job.selected_pages = new_pages
    job.page_results = records
    job.page_spec = format_page_spec(new_pages)
    job.group_links = {}
    db.commit()
    db.refresh(job)
    return {
        "message": f"Đã xóa trang {page} khỏi bản nháp (còn {len(new_pages)} trang).",
        "removed_page": page,
        "job": _serialize(job),
    }


@router.post("/{material_id}/smart-jobs/{job_id}/prune-unreviewed")
def prune_unreviewed_pages(material_id: int, job_id: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    """Keep ONLY reviewed pages in the draft and remove all unextracted/unreviewed pages."""
    job = _job(db, material_id, job_id)
    selected = list(job.selected_pages or [])
    records = dict(job.page_results or {})
    kept = [p for p in selected if bool((records.get(str(p)) or {}).get("reviewed"))]
    removed = [p for p in selected if p not in kept]
    if not kept:
        raise HTTPException(409, "Chưa có trang nào được kiểm duyệt để giữ lại. Hãy duyệt ít nhất 1 trang trước.")
    if not removed:
        return {
            "message": "Tất cả các trang trong bản nháp đều đã được kiểm duyệt.",
            "removed_pages": [],
            "kept_pages": kept,
            "job": _serialize(job),
        }
    job.selected_pages = kept
    job.page_results = {str(p): records[str(p)] for p in kept if str(p) in records}
    job.page_spec = format_page_spec(kept)
    job.group_links = {}
    db.commit()
    db.refresh(job)
    return {
        "message": f"Đã xóa {len(removed)} trang chưa kiểm duyệt ({', '.join(map(str, removed))}), giữ lại {len(kept)} trang đã duyệt ({', '.join(map(str, kept))}).",
        "removed_pages": removed,
        "kept_pages": kept,
        "job": _serialize(job),
    }


@router.put("/{material_id}/smart-jobs/{job_id}/pages/{page}")
def review_page(material_id: int, job_id: int, page: int, payload: ReviewPage,
                user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    """Teacher can edit a page and explicitly sign off after comparing it with source PDF."""
    job = _job(db, material_id, job_id)
    if page not in job.selected_pages or str(page) not in (job.page_results or {}):
        raise HTTPException(404, "Trang này chưa có bản nháp trích xuất.")
    try:
        cleaned = normalize_page(payload.content, page)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    records = dict(job.page_results or {})
    previous = dict(records[str(page)])
    previous["data"] = cleaned
    previous["reviewed"] = bool(payload.confirm_review)
    previous["reviewed_by"] = user.id if payload.confirm_review else None
    previous["reviewed_at"] = datetime.utcnow().isoformat() if payload.confirm_review else None
    records[str(page)] = previous
    job.page_results = records
    # If metadata/group boundaries change, previously linked groups must be reconfirmed.
    job.group_links = {}
    db.commit(); db.refresh(job)
    return _serialize(job)


@router.get("/{material_id}/smart-candidate-lessons")
def candidate_lessons(material_id: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    """List actual DB lessons; linking is a Teacher decision, not a title guess."""
    _material(db, material_id)
    result = db.execute(select(Lesson.id, Lesson.course_id, Course.code, Course.title, Lesson.lesson_number, Lesson.title)
        .join(Course, Lesson.course_id == Course.id).order_by(Course.id, Lesson.lesson_number)).all()
    return [{"id": r[0], "course_id": r[1], "course_code": r[2], "course_title": r[3],
             "lesson_number": r[4], "lesson_title": r[5]} for r in result]


@router.post("/{material_id}/smart-jobs/{job_id}/create-and-link-group", status_code=201)
def create_lesson_and_link_group(
    material_id: int,
    job_id: int,
    payload: CreateAndLinkGroup,
    user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    """Create a brand-new Lesson row (new ID, no overwrite of existing lessons) and link this PDF group to it."""
    material = _material(db, material_id)
    job = _job(db, material_id, job_id)
    groups = group_extracted_pages(job.selected_pages, job.page_results or {})
    group = next((g for g in groups if g["first_page"] == payload.first_page), None)
    if group is None:
        raise HTTPException(404, "Nhóm trang không còn tồn tại; kiểm tra lại bản nháp.")
    if group["is_frontmatter"]:
        raise HTTPException(409, "Bìa / mục lục không phải nội dung bài học.")
    if not group["reviewed"]:
        raise HTTPException(409, "Giáo viên cần duyệt các trang trong nhóm trước khi tạo & liên kết bài mới.")

    target_course_id = payload.course_id or material.course_id
    course = db.get(Course, target_course_id)
    if course is None:
        raise HTTPException(404, "Không tìm thấy khóa học để thêm bài mới.")

    if payload.lesson_number is not None:
        target_number = payload.lesson_number
        dup = db.scalar(
            select(Lesson.id).where(
                Lesson.course_id == course.id,
                Lesson.lesson_number == target_number,
            )
        )
        if dup is not None:
            max_num = db.scalar(select(func.max(Lesson.lesson_number)).where(Lesson.course_id == course.id)) or 0
            raise HTTPException(
                409,
                f"Bài số {target_number} đã có trong khóa “{course.title}”. Hãy để trống ô Số bài để hệ thống tự lấy Bài {max_num + 1}.",
            )
    else:
        max_num = db.scalar(select(func.max(Lesson.lesson_number)).where(Lesson.course_id == course.id)) or 0
        target_number = max_num + 1

    new_lesson = Lesson(
        course_id=course.id,
        lesson_number=target_number,
        title=payload.title.strip(),
        objective=(payload.objective.strip() if payload.objective and payload.objective.strip() else f"Trích xuất từ PDF trang {', '.join(map(str, group['pages']))}"),
        estimated_minutes=20,
        is_published=False,
    )
    db.add(new_lesson)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Số bài bị trùng trong khóa học đã chọn.") from exc

    links = dict(job.group_links or {})
    links[str(group["first_page"])] = new_lesson.id
    job.group_links = links
    db.commit()
    db.refresh(new_lesson)
    db.refresh(job)

    return {
        "message": f"Đã tạo bài học mới ID #{new_lesson.id} ({course.code} · Bài {new_lesson.lesson_number}: {new_lesson.title}) và liên kết nháp với trang {', '.join(map(str, group['pages']))}!",
        "lesson": {
            "id": new_lesson.id,
            "course_id": course.id,
            "course_code": course.code,
            "course_title": course.title,
            "lesson_number": new_lesson.lesson_number,
            "lesson_title": new_lesson.title,
        },
        "group": group["pages"],
        "lesson_id": new_lesson.id,
    }


@router.post("/{material_id}/smart-jobs/{job_id}/link-group")
def link_group(material_id: int, job_id: int, payload: LinkGroup,
               user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    job = _job(db, material_id, job_id)
    target = db.get(Lesson, payload.lesson_id)
    if target is None:
        raise HTTPException(404, "Không có bài học đích.")
    groups = group_extracted_pages(job.selected_pages, job.page_results or {})
    group = next((g for g in groups if g["first_page"] == payload.first_page), None)
    if group is None:
        raise HTTPException(404, "Nhóm trang không còn tồn tại; kiểm tra lại bản nháp.")
    if group["is_frontmatter"]:
        raise HTTPException(409, "Bìa / mục lục không phải nội dung bài học, không liên kết tự động.")
    if not group["reviewed"]:
        raise HTTPException(409, "Giáo viên cần rà soát tất cả trang trong nhóm trước khi liên kết.")
    links = dict(job.group_links or {})
    links[str(group["first_page"])] = target.id
    job.group_links = links
    db.commit(); db.refresh(job)
    return {"message": "Đã ghi liên kết trong BẢN NHÁP. Chưa sửa nội dung hoặc xuất bản bài học.",
            "group": group["pages"], "lesson_id": target.id}


@router.get("/{material_id}/smart-jobs/{job_id}/export")
def export_job(material_id: int, job_id: int, user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    job = _job(db, material_id, job_id)
    export = _serialize(job)
    export["notice"] = "DRAFT ONLY. Original PDF page numbers preserved. Teacher must verify and approve; do not publish automatically."
    body = json.dumps(export, indent=2, ensure_ascii=False).encode("utf-8")
    return Response(content=body, media_type="application/json; charset=utf-8", headers={
        "Content-Disposition": f'attachment; filename="smart_pdf_draft_{job.id}.json"',
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })
