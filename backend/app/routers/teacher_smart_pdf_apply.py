"""V11 Teacher-controlled import from reviewed SmartPDF draft into official lessons.

Preview: no writes. Apply: explicit selections, version token, student-history guard,
full snapshots in audit, then UNPUBLISH; never touches user progress or topic courses.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.lesson import Lesson
from app.services.smart_pdf_student_reset import reset_student_lesson, snapshot_student_lesson  # V13_PROGRESS_RESET
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.smart_pdf_apply_audit import SmartPdfApplyAudit
from app.models.smart_pdf_draft import SmartPdfDraft
from app.models.user import User
from app.routers.teacher_materials import require_textbook_teacher
from app.services.smart_pdf_apply import (
    SECTION_KEYS, apply_sections, content_snapshot, find_reviewed_linked_group,
    fingerprint, preview, proposed_content, student_usage,
)

router = APIRouter(prefix="/teacher/materials", tags=["Giáo viên - Áp dụng nháp PDF V11"])


class ApplyRequest(BaseModel):
    first_page: int = Field(ge=1)
    lesson_id: int = Field(ge=1)
    preview_token: str = Field(min_length=64, max_length=64, pattern=r"^[a-f0-9]{64}$")
    selected_sections: list[str] = Field(min_length=1, max_length=6)
    confirmed_source_pages: bool
    confirmed_replace: bool
    confirmed_republish: bool
    reset_student_progress: bool = False
    reset_confirmation: str | None = Field(default=None, max_length=80)


def _load(db: Session, material_id: int, job_id: int, first_page: int, *, lock: bool = False):
    query = select(SmartPdfDraft).where(SmartPdfDraft.id == job_id, SmartPdfDraft.material_id == material_id)
    if lock:
        query = query.with_for_update()
    job = db.scalar(query)
    if not job:
        raise HTTPException(404, "Không tìm thấy bản nháp của PDF này.")
    lesson_id = (job.group_links or {}).get(str(first_page))
    if not lesson_id:
        raise HTTPException(409, "Teacher cần lưu liên kết nháp với bài học trước.")
    lq = select(Lesson).where(Lesson.id == int(lesson_id))
    if lock:
        lq = lq.with_for_update()
    lesson = db.scalar(lq)
    if not lesson:
        raise HTTPException(404, "Bài học đã liên kết không còn tồn tại.")
    try:
        group = find_reviewed_linked_group(job, first_page, lesson.id)
    except (ValueError, TypeError) as exc:
        raise HTTPException(409, str(exc)) from exc
    return job, lesson, group


@router.get("/{material_id}/smart-jobs/{job_id}/apply-preview/{first_page}")
def get_apply_preview(material_id: int, job_id: int, first_page: int,
                      user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    job, lesson, group = _load(db, material_id, job_id, first_page)
    return preview(db, job, lesson, group)


@router.post("/{material_id}/smart-jobs/{job_id}/apply-group")
def apply_reviewed_group(material_id: int, job_id: int, payload: ApplyRequest,
                         user: User = Depends(require_textbook_teacher), db: Session = Depends(get_db)):
    if not payload.confirmed_source_pages or not payload.confirmed_replace or not payload.confirmed_republish:
        raise HTTPException(400, "Teacher cần xác nhận nguồn, thay nội dung và duyệt xuất bản lại.")
    sections = list(dict.fromkeys(payload.selected_sections))
    if len(sections) != len(payload.selected_sections) or any(s not in SECTION_KEYS for s in sections):
        raise HTTPException(422, "Phần nội dung được chọn không hợp lệ hoặc bị trùng.")
    try:
        # Lock draft and lesson; prevents two Teacher actions from applying the
        # same stale preview concurrently and blocks dependent FK writes.
        job, lesson, group = _load(db, material_id, job_id, payload.first_page, lock=True)
        if lesson.id != payload.lesson_id:
            raise HTTPException(409, "Bài học đích đã thay đổi; kiểm tra lại liên kết.")
        check = preview(db, job, lesson, group)
        if check["preview_token"] != payload.preview_token:
            raise HTTPException(409, "Bản nháp hoặc bài học đã thay đổi. Hãy Xem trước lại.")
        if check["blockers"]:
            raise HTTPException(409, "; ".join(check["blockers"]))
        if check["requires_student_reset"]:
            if not payload.reset_student_progress or payload.reset_confirmation != f"DAT LAI BAI {lesson.id}":
                raise HTTPException(409, "Bài đã có tiến độ học viên. Phải chọn đặt lại và nhập đúng mã xác nhận Bài này.")
        elif payload.reset_student_progress:
            raise HTTPException(409, "Không có tiến độ cần đặt lại; vui lòng xem trước lại và bỏ chọn đặt lại.")
        by_key = {item["key"]: item for item in check["sections"]}
        for section in sections:
            if not by_key[section]["can_select"]:
                raise HTTPException(409, f"{by_key[section]['label']} chưa đủ thông tin để áp dụng. Sửa bản nháp và duyệt lại.")
        # Snapshot all affected learners BEFORE changing anything.
        learner_before = snapshot_student_lesson(db, lesson.id) if payload.reset_student_progress else None
        before = content_snapshot(db, lesson)
        proposed, errors, _ = proposed_content(job, group)
        if any(errors[key] for key in sections):
            raise HTTPException(409, "Có dữ liệu chưa hoàn chỉnh. Hãy rà soát lại trang PDF.")
        old_pub = db.scalar(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id == lesson.id))
        # Publication audit is unique per lesson in the existing system. Preserve
        # its exact evidence in the V11 immutable history BEFORE removing the old
        # row so that Teacher can review/publish the new draft separately.
        previous_publication = before["publication"]
        if old_pub:
            db.delete(old_pub)
            db.flush()
        lesson.is_published = False
        if payload.reset_student_progress:
            reset_student_lesson(db, lesson.id)
            if any(student_usage(db, lesson.id).values()):
                raise HTTPException(409, "Dữ liệu học viên chưa được đặt lại hoàn toàn; giao dịch đã hủy.")
        apply_sections(db, lesson, proposed, sections)
        after = content_snapshot(db, lesson)
        source = {str(page): job.page_results[str(page)] for page in group["pages"]}
        if learner_before is not None:
            source["_progress_reset_v13"] = {"lesson_id": lesson.id, "confirmed": True,
                                               "records_before_reset": learner_before}
        record = SmartPdfApplyAudit(
            lesson_id=lesson.id, material_id=material_id, smart_job_id=job_id,
            first_page=group["first_page"], pages=group["pages"],
            selected_sections=sections, created_by_id=user.id,
            old_snapshot=before, new_snapshot=after,
            source_snapshot=source, previous_publication=previous_publication,
            before_sha256=fingerprint(before), after_sha256=fingerprint(after),
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return {"status": "applied_as_draft", "lesson_id": lesson.id,
                "applied_sections": sections, "pages": group["pages"],
                "audit_id": record.id, "is_published": False,
                "message": ("Đã áp dụng và đặt lại tiến độ riêng bài này; lưu bản sao nội dung và lịch sử học viên trong nhật ký. "
                            if payload.reset_student_progress else "Đã áp dụng phần được chọn và lưu bản cũ vào nhật ký. ")
                           + "Bài chuyển về nháp; Teacher cần kiểm tra & xuất bản lại."}
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Xung đột dữ liệu liên kết. Nội dung cũ vẫn được bảo vệ; kiểm tra lại bài học.") from exc
    except Exception:
        db.rollback()
        raise
