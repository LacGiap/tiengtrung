"""V12: manual, optimistic-concurrency-safe editor for SmartPDF page drafts.

Only touches smart_pdf_drafts.page_results JSON. Does not edit lessons,
publication, progress or the uploaded PDF. No AI calls.
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.smart_pdf_draft import SmartPdfDraft
from app.models.user import User
from app.routers.teacher_materials import require_textbook_teacher
from app.services.smart_pdf_extractor import group_extracted_pages, normalize_page

router = APIRouter(prefix="/teacher/materials", tags=["Giáo viên - Biên tập học liệu PDF V12"])


def _digest(record: dict[str, Any]) -> str:
    obj = {"data": record.get("data"), "teacher_quiz": record.get("teacher_quiz", []),
           "reviewed": bool(record.get("reviewed"))}
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, default=str,
                                     separators=(",", ":")).encode("utf-8")).hexdigest()


def _load(db: Session, material_id: int, job_id: int, page: int, lock: bool = False):
    stmt = select(SmartPdfDraft).where(SmartPdfDraft.id == job_id, SmartPdfDraft.material_id == material_id)
    if lock:
        stmt = stmt.with_for_update()
    job = db.scalar(stmt)
    if not job:
        raise HTTPException(404, "Không tìm thấy bản nháp PDF.")
    if page not in (job.selected_pages or []):
        raise HTTPException(404, "Trang này không thuộc bản nháp đã chọn.")
    record = (job.page_results or {}).get(str(page))
    if not isinstance(record, dict) or not isinstance(record.get("data"), dict):
        raise HTTPException(404, "Trang này chưa được Gemini trích xuất.")
    return job, record


def _validate_quiz(items: list, page: int, *, strict: bool = False) -> list[dict]:
    if not isinstance(items, list) or len(items) > 30:
        raise HTTPException(422, "Tối đa 30 câu trắc nghiệm do Teacher biên tập trên một trang.")
    result: list[dict] = []
    for i, item in enumerate(items, start=1):
        if not isinstance(item, dict):
            raise HTTPException(422, f"Câu trắc nghiệm {i} không đúng định dạng.")
        question = str(item.get("question") or "").strip()[:2500]
        options = item.get("options")
        if not isinstance(options, list) or len(options) != 4:
            raise HTTPException(422, f"Câu {i} phải có đúng 4 lựa chọn A/B/C/D (được để trống khi lưu nháp).")
        opts = [str(o or "").strip()[:500] for o in options]
        answer = str(item.get("correct_answer") or "").strip()[:500]
        explanation = str(item.get("explanation_vi") or "").strip()[:2500]
        source = item.get("source_pdf_page", page)
        if source != page:
            raise HTTPException(422, f"Câu {i} sai trang nguồn; chỉ được dùng trang {page}.")
        if strict and (not question or not all(opts) or len(set(opts)) != 4 or answer not in opts):
            raise HTTPException(422, f"Câu {i} chưa đủ đề, 4 đáp án khác nhau và đáp án đúng; chưa thể duyệt.")
        result.append({"question": question, "options": opts, "correct_answer": answer,
                       "explanation_vi": explanation, "source_pdf_page": page})
    return result


class EditPage(BaseModel):
    expected_revision: str = Field(min_length=64, max_length=64, pattern=r"^[a-f0-9]{64}$")
    data: dict
    teacher_quiz: list[dict] = Field(default_factory=list, max_length=30)
    action: Literal["save", "approve"] = "save"
    confirmed_pdf: bool = False


@router.get("/{material_id}/smart-jobs/{job_id}/editor/pages/{page}")
def get_editor_page(material_id: int, job_id: int, page: int,
                    user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    job, record = _load(db, material_id, job_id, page)
    group = next((g for g in group_extracted_pages(job.selected_pages, job.page_results or {}) if page in g["pages"]), None)
    return {"page": page, "revision": _digest(record), "reviewed": bool(record.get("reviewed")),
            "data": record["data"], "teacher_quiz": record.get("teacher_quiz") or [],
            "linked_lesson_id": (job.group_links or {}).get(str(group["first_page"])) if group else None,
            "group_pages": group["pages"] if group else [page],
            "last_editor_id": record.get("edited_by"), "last_edited_at": record.get("edited_at")}


@router.put("/{material_id}/smart-jobs/{job_id}/editor/pages/{page}")
def edit_page(material_id: int, job_id: int, page: int, payload: EditPage,
              user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    job, original = _load(db, material_id, job_id, page, lock=True)
    if _digest(original) != payload.expected_revision:
        raise HTTPException(409, "Trang đã được chỉnh sửa ở phiên khác. Tải lại bản mới trước khi lưu.")
    if payload.action == "approve" and not payload.confirmed_pdf:
        raise HTTPException(400, "Teacher cần xác nhận đã đối chiếu PDF trước khi duyệt.")
    old = original["data"]
    # Top-level chapter recognition comes from the extraction evidence, not this
    # editor. Prevent a typed section title from moving pages into other groups.
    if payload.data.get("pdf_page") != page:
        raise HTTPException(422, "Không thể đổi số trang PDF nguồn.")
    for field in ("lesson", "page_kind"):
        if payload.data.get(field) != old.get(field):
            raise HTTPException(422, f"Không thể đổi '{field}' trong trình biên tập. Dùng trang trích xuất để kiểm tra nhận diện bài.")
    try:
        normalized = normalize_page(payload.data, page)
    except ValueError as exc:
        raise HTTPException(422, f"Nội dung trang {page} chưa hợp lệ: {exc}") from exc
    # Preserve the validated source markers; avoid duplicated warnings caused by
    # repeated normalize operations on a manually corrected draft.
    normalized["lesson"] = old["lesson"]
    normalized["page_kind"] = old["page_kind"]
    normalized["warnings"] = list(dict.fromkeys(normalized.get("warnings") or []))[:50]
    quiz = _validate_quiz(payload.teacher_quiz, page, strict=payload.action == "approve")
    if len(json.dumps({"data": normalized, "teacher_quiz": quiz}, ensure_ascii=False)) > 110_000:
        raise HTTPException(422, "Nội dung trang quá lớn, vui lòng chia nhỏ.")
    now = datetime.now(timezone.utc).isoformat()
    fresh = dict(original)
    fresh.update(data=normalized, teacher_quiz=quiz,
                 reviewed=payload.action == "approve", edited_by=user.id, edited_at=now,
                 reviewed_by=user.id if payload.action == "approve" else None,
                 reviewed_at=now if payload.action == "approve" else None)
    log = list(fresh.get("editor_log") or [])[-19:]
    log.append({"actor_id": user.id, "at": now, "action": payload.action,
                "before": _digest(original), "after": _digest(fresh)})
    fresh["editor_log"] = log
    records = dict(job.page_results or {})
    records[str(page)] = fresh
    # Lesson/page-kind are immutable, so a manual correction cannot silently
    # change group boundaries. Still drop links if some group logic changes.
    old_groups = [(g["first_page"], tuple(g["pages"])) for g in group_extracted_pages(job.selected_pages, job.page_results or {})]
    new_groups = [(g["first_page"], tuple(g["pages"])) for g in group_extracted_pages(job.selected_pages, records)]
    if old_groups != new_groups:
        job.group_links = {}
    job.page_results = records
    db.commit()
    return {"status": "reviewed" if payload.action == "approve" else "saved_as_draft",
            "revision": _digest(fresh), "reviewed": bool(fresh["reviewed"]),
            "links_preserved": old_groups == new_groups,
            "message": "Đã đối chiếu và duyệt trang; có thể xem trước áp dụng." if payload.action == "approve"
                       else "Đã lưu nháp. Trang cần Teacher đối chiếu và duyệt lại trước khi áp dụng."}
