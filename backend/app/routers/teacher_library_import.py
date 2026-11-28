"""Teacher-only, explicit, idempotent import of editorial draft content."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.permissions import require_teacher
from app.db.database import get_db
from app.models.user import User
from app.services.editorial_importer import import_drafts, load_dataset

router = APIRouter(prefix="/teacher", tags=["Giáo viên - Học liệu nháp"])


@router.get("/editorial-library-preview")
def editorial_preview(current_user: User = Depends(require_teacher)):
    data = load_dataset()
    return {
        "status": "draft_only", "core_stages": len(data["hsK1_15_stages"]),
        "core_units": len(data["hsK1_30_units"]),
        "core_words": len(data["hsK1_vocabulary"]),
        "specialized_courses": len(data["specialized_courses_6"]),
        "specialized_lessons": len(data["specialized_lessons_30"]),
        "notice": "Nội dung tự biên soạn, chưa được kiểm duyệt; không tự xuất bản."
    }


@router.post("/editorial-library-import")
def editorial_import(current_user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    try:
        summary = import_drafts(db)
        db.commit()
        return {"status": "ok", "summary": summary,
                "message": "Đã nhập bản nháp; không có bài nào được tự động xuất bản."}
    except (AssertionError, ValueError) as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Dừng nhập để bảo vệ dữ liệu cũ: {exc}") from exc
    except Exception:
        db.rollback()
        raise
