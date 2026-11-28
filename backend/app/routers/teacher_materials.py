"""Teacher-only source PDF storage. No OCR, no auto-publishing.

PDFs live in backend/storage/textbooks, *outside* static frontend assets.
No file system path supplied by the client is ever used as a destination.
"""

import hashlib
import re
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict
from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.permissions import require_teacher
from app.db.database import get_db
from app.models.course import Course
from app.models.textbook_material import TextbookMaterial
from app.models.user import User


router = APIRouter(prefix="/teacher", tags=["Giáo viên - Giáo trình"])


def require_textbook_teacher(user: User = Depends(require_teacher)) -> User:
    """Only a Teacher can manage official textbook source files."""
    if user.role != "teacher":
        raise HTTPException(status_code=403, detail="Chỉ giáo viên được quản lý giáo trình.")
    return user


# The current uploaded HSK1 PDF is about 63 MB. Upload one document at a time.
MAX_FILE_BYTES = 100 * 1024 * 1024
CHUNK_BYTES = 1024 * 1024
STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage" / "textbooks"
STORED_NAME_PATTERN = re.compile(r"^[0-9a-f]{32}\.pdf$")


class TeacherCourseOut(BaseModel):
    id: int
    code: str
    title: str
    level: str
    total_lessons: int
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class TextbookMaterialOut(BaseModel):
    id: int
    course_id: int
    uploaded_by_id: int | None
    original_filename: str
    sha256: str
    size_bytes: int
    page_count: int
    created_at: str  # ISO format returned by serialization helper below


def _material_out(material: TextbookMaterial) -> dict:
    return {
        "id": material.id,
        "course_id": material.course_id,
        "uploaded_by_id": material.uploaded_by_id,
        "original_filename": material.original_filename,
        "sha256": material.sha256,
        "size_bytes": material.size_bytes,
        "page_count": material.page_count,
        "created_at": material.created_at.isoformat() if material.created_at else "",
    }


def _require_course(db: Session, course_id: int) -> Course:
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(404, "Không tìm thấy khóa học.")
    return course


def _clean_display_filename(filename: str | None) -> str:
    # Windows and POSIX path separators are discarded; never persist a path.
    original = (filename or "").replace("\\", "/").split("/")[-1]
    original = "".join(ch for ch in original if ch.isprintable()).strip()
    if not original or len(original) > 255 or not original.lower().endswith(".pdf"):
        raise HTTPException(400, "Chỉ chấp nhận tệp .pdf có tên hợp lệ.")
    return original


def _material_file(material: TextbookMaterial) -> Path:
    # The persisted name is server-generated, never the user-supplied file name.
    if not STORED_NAME_PATTERN.fullmatch(material.stored_filename or ""):
        raise HTTPException(404, "Không tìm thấy tệp giáo trình.")
    path = STORAGE_DIR / material.stored_filename
    if not path.is_file():
        raise HTTPException(404, "Tệp PDF không còn trên máy chủ.")
    return path


@router.get("/courses", response_model=list[TeacherCourseOut])
def get_teacher_courses(
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    """Teacher sees active AND draft courses; Student cannot call this API."""
    return db.scalars(select(Course).order_by(Course.id.asc())).all()


@router.get("/courses/{course_id}/materials", response_model=list[TextbookMaterialOut])
def get_course_materials(
    course_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    _require_course(db, course_id)
    materials = db.scalars(
        select(TextbookMaterial)
        .where(TextbookMaterial.course_id == course_id)
        .order_by(TextbookMaterial.created_at.desc(), TextbookMaterial.id.desc())
    ).all()
    return [_material_out(m) for m in materials]


@router.post(
    "/courses/{course_id}/materials",
    status_code=status.HTTP_201_CREATED,
    response_model=TextbookMaterialOut,
)
def upload_course_material(
    course_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    """Store and index a PDF source only. Never creates/approves any lesson."""
    _require_course(db, course_id)
    original_filename = _clean_display_filename(file.filename)
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid4().hex}.pdf"
    target = STORAGE_DIR / stored_filename
    temp = STORAGE_DIR / f"{uuid4().hex}.upload"

    size_bytes = 0
    digest = hashlib.sha256()
    try:
        # Stream to disk. Do not buffer the whole 63 MB scan in RAM.
        with temp.open("xb") as output:
            while True:
                chunk = file.file.read(CHUNK_BYTES)
                if not chunk:
                    break
                if size_bytes == 0 and not chunk.startswith(b"%PDF-"):
                    raise HTTPException(400, "Tệp không có định dạng PDF hợp lệ.")
                size_bytes += len(chunk)
                if size_bytes > MAX_FILE_BYTES:
                    raise HTTPException(413, "PDF vượt quá giới hạn 100 MB.")
                digest.update(chunk)
                output.write(chunk)

        if size_bytes == 0:
            raise HTTPException(400, "Tệp PDF rỗng.")

        try:
            with temp.open("rb") as source:
                pdf = PdfReader(source, strict=False)
                if pdf.is_encrypted:
                    raise HTTPException(400, "PDF có mật khẩu chưa được hỗ trợ.")
                page_count = len(pdf.pages)
                if page_count <= 0:
                    raise ValueError("PDF has no pages")
        except HTTPException:
            raise
        except Exception as error:
            raise HTTPException(400, "Không thể đọc PDF hoặc PDF bị lỗi.") from error

        sha256 = digest.hexdigest()
        duplicate = db.scalar(
            select(TextbookMaterial.id).where(
                TextbookMaterial.course_id == course_id,
                TextbookMaterial.sha256 == sha256,
            )
        )
        if duplicate is not None:
            raise HTTPException(409, "Tài liệu này đã được tải lên cho khóa học.")

        # Move only after the PDF and size have been checked.
        temp.replace(target)
        material = TextbookMaterial(
            course_id=course_id,
            uploaded_by_id=current_user.id,
            original_filename=original_filename,
            stored_filename=stored_filename,
            sha256=sha256,
            size_bytes=size_bytes,
            page_count=page_count,
        )
        db.add(material)
        try:
            db.commit()
            db.refresh(material)
        except IntegrityError as error:
            db.rollback()
            raise HTTPException(409, "Tài liệu này đã tồn tại.") from error
        return _material_out(material)
    except Exception:
        # If a DB transaction or validation fails, no unindexed file remains.
        db.rollback()
        target.unlink(missing_ok=True)
        raise
    finally:
        temp.unlink(missing_ok=True)
        file.file.close()


@router.get("/materials/{material_id}/file")
def view_teacher_material(
    material_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = db.get(TextbookMaterial, material_id)
    if not material:
        raise HTTPException(404, "Không tìm thấy tài liệu giáo trình.")
    path = _material_file(material)
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=material.original_filename,
        content_disposition_type="inline",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
