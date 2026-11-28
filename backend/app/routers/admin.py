from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.permissions import require_admin
from app.db.database import get_db
from app.models.lesson import Lesson
from app.models.user import User


router = APIRouter(
    prefix="/admin",
    tags=["Quản trị viên"],
)


@router.get("/dashboard")
def admin_dashboard(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total_users = db.scalar(
        select(
            func.count(User.id)
        )
    ) or 0

    total_students = db.scalar(
        select(
            func.count(User.id)
        ).where(
            User.role == "student"
        )
    ) or 0

    total_teachers = db.scalar(
        select(
            func.count(User.id)
        ).where(
            User.role == "teacher"
        )
    ) or 0

    total_lessons = db.scalar(
        select(
            func.count(Lesson.id)
        )
    ) or 0

    return {
        "message": "Truy cập trang quản trị thành công.",
        "admin": {
            "id": current_user.id,
            "email": current_user.email,
            "full_name": current_user.full_name,
            "role": current_user.role,
        },
        "stats": {
            "total_users": total_users,
            "total_students": total_students,
            "total_teachers": total_teachers,
            "total_lessons": total_lessons,
        },
    }
