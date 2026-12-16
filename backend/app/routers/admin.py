from fastapi import APIRouter, Depends, HTTPException, status
from google import genai
from google.genai import types
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.permissions import require_admin
from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.user import User
from app.services.ai_usage_tracker import (
    _configured_key_for_group,
    get_ai_usage_snapshot,
    is_quota_error,
    record_ai_error,
    record_ai_success,
    reset_today_ai_usage,
)


router = APIRouter(
    prefix="/admin",
    tags=["Quản trị viên"],
)


class AdminUserUpdateRequest(BaseModel):
    role: str | None = None
    is_active: bool | None = None


@router.get("/dashboard")
def admin_dashboard(
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total_users = db.scalar(select(func.count(User.id))) or 0

    total_students = (
        db.scalar(select(func.count(User.id)).where(User.role == "student")) or 0
    )

    total_teachers = (
        db.scalar(select(func.count(User.id)).where(User.role == "teacher")) or 0
    )

    total_admins = (
        db.scalar(select(func.count(User.id)).where(User.role == "admin")) or 0
    )

    active_users = (
        db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0
    )

    total_lessons = db.scalar(select(func.count(Lesson.id))) or 0
    published_lessons = (
        db.scalar(select(func.count(Lesson.id)).where(Lesson.is_published.is_(True)))
        or 0
    )
    total_courses = db.scalar(select(func.count(Course.id))) or 0

    recent_users = db.scalars(
        select(User).order_by(User.created_at.desc()).limit(25)
    ).all()

    courses = db.scalars(select(Course).order_by(Course.id.asc())).all()
    lesson_counts = dict(
        db.execute(
            select(Lesson.course_id, func.count(Lesson.id)).group_by(Lesson.course_id)
        ).all()
    )
    published_counts = dict(
        db.execute(
            select(Lesson.course_id, func.count(Lesson.id))
            .where(Lesson.is_published.is_(True))
            .group_by(Lesson.course_id)
        ).all()
    )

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
            "total_admins": total_admins,
            "active_users": active_users,
            "total_lessons": total_lessons,
            "published_lessons": published_lessons,
            "draft_lessons": max(0, total_lessons - published_lessons),
            "total_courses": total_courses,
        },
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in recent_users
        ],
        "courses": [
            {
                "id": c.id,
                "code": c.code,
                "title": c.title,
                "level": c.level,
                "is_active": c.is_active,
                "lesson_count": int(lesson_counts.get(c.id, 0)),
                "published_count": int(published_counts.get(c.id, 0)),
            }
            for c in courses
        ],
        "ai_usage": get_ai_usage_snapshot(),
    }


@router.patch("/users/{user_id}")
def admin_update_user(
    user_id: int,
    payload: AdminUserUpdateRequest,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy tài khoản.",
        )

    next_role = target.role
    if payload.role is not None:
        normalized_role = payload.role.strip().lower()
        if normalized_role not in {"student", "teacher", "admin"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vai trò không hợp lệ (chỉ nhận student, teacher hoặc admin).",
            )
        if target.id == current_user.id and normalized_role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể tự hạ quyền tài khoản quản trị đang đăng nhập.",
            )
        next_role = normalized_role

    next_active = target.is_active if payload.is_active is None else payload.is_active
    if target.id == current_user.id and not next_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể tự khóa tài khoản quản trị đang đăng nhập.",
        )

    # Protect against removing or disabling the last active administrator account.
    if target.role == "admin" and target.is_active and (next_role != "admin" or not next_active):
        active_admins = (
            db.scalar(
                select(func.count(User.id)).where(
                    User.role == "admin",
                    User.is_active.is_(True),
                )
            )
            or 0
        )
        if active_admins <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Hệ thống phải giữ lại ít nhất một tài khoản quản trị viên đang hoạt động.",
            )

    target.role = next_role
    target.is_active = next_active

    db.commit()
    db.refresh(target)

    return {
        "id": target.id,
        "email": target.email,
        "full_name": target.full_name,
        "role": target.role,
        "is_active": target.is_active,
        "created_at": target.created_at.isoformat() if target.created_at else None,
    }


@router.post("/ai-usage/check")
def admin_check_ai_quota(
    payload: dict | None = None,
    current_user: User = Depends(require_admin),
):
    """Send a minimal 1-token ping to Gemini to verify live key & quota status."""
    group = str((payload or {}).get("group") or "general").strip().lower()
    api_key = _configured_key_for_group(group)
    if not api_key:
        return {
            "ok": False,
            "quota_exceeded": False,
            "message": f"Nhóm '{group}' chưa cấu hình API key trong backend/.env.",
            "ai_usage": get_ai_usage_snapshot(),
        }

    models_to_try = list(
        dict.fromkeys(
            m
            for m in (
                "gemini-3.5-flash-lite",
                "gemini-3.6-flash",
                "gemini-3.8-flash",
                settings.gemini_model.strip(),
                "gemini-3.5-flash",
            )
            if m
        )
    )

    last_exc: Exception | None = None
    with genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=10_000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    ) as client:
        for model_name in models_to_try:
            try:
                res = client.models.generate_content(
                    model=model_name,
                    contents="Reply OK",
                    config=types.GenerateContentConfig(max_output_tokens=4),
                )
                record_ai_success(group, model_name, res)
                return {
                    "ok": True,
                    "quota_exceeded": False,
                    "model": model_name,
                    "message": f"Kết nối thành công ({model_name}) — API Key vẫn còn hạn mức hoạt động tốt!",
                    "ai_usage": get_ai_usage_snapshot(),
                }
            except Exception as exc:
                last_exc = exc
                record_ai_error(group, model_name, exc)
                if is_quota_error(exc):
                    return {
                        "ok": False,
                        "quota_exceeded": True,
                        "model": model_name,
                        "message": f"Cảnh báo 429 RESOURCE_EXHAUSTED trên {model_name}: API Key đã chạm giới hạn hạn mức!",
                        "ai_usage": get_ai_usage_snapshot(),
                    }

    return {
        "ok": False,
        "quota_exceeded": False,
        "message": f"Chưa kết nối được tới Gemini ({type(last_exc).__name__ if last_exc else 'Unknown'}).",
        "ai_usage": get_ai_usage_snapshot(),
    }


@router.post("/ai-usage/reset-today")
def admin_reset_ai_usage(
    current_user: User = Depends(require_admin),
):
    return {
        "message": "Đã đặt lại bộ đếm lưu lượng AI trong ngày.",
        "ai_usage": reset_today_ai_usage(),
    }
