"""Public catalog: safe metadata, never expose unpublished lesson contents or IDs."""
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.services.hsk1_title_display_v1581 import public_lesson_title

router = APIRouter(prefix="/catalog", tags=["Thư viện khóa học"])

LEGACY_HIDDEN_CODES = {"HSK1", "HSK1_NEW_3_0"}

TOPIC_META = {
    "CD_VANPHONG_26": ("Văn phòng", "💻", "office"),
    "CD_NHAMAY_26": ("Nhà máy & sản xuất", "🏭", "factory"),
    "CD_KHOVAN_26": ("Kho vận & Logistics", "📦", "logistics"),
    "CD_KINHDOANH_26": ("Kinh doanh", "🤝", "business"),
    "CD_NHAHANG_26": ("Nhà hàng & dịch vụ", "🍽️", "restaurant"),
    "CD_DULICH_26": ("Du lịch", "✈️", "travel"),
}


@router.get("/courses")
def catalog(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Course)
        .where(Course.code.notin_(LEGACY_HIDDEN_CODES))
        .order_by(Course.id.asc())
    ).all()

    out = []
    for course in rows:
        lessons = db.scalars(
            select(Lesson)
            .where(Lesson.course_id == course.id)
            .order_by(Lesson.lesson_number.asc())
        ).all()
        active = bool(course.is_active)
        code_upper = (course.code or "").upper()
        level_upper = (course.level or "").upper()
        is_hsk = code_upper.startswith("HSK") or level_upper.startswith("HSK")
        is_known_topic = course.code in TOPIC_META

        planned = max(
            15 if course.code == "HSK1_ED_2026" else (10 if is_known_topic else 0),
            course.total_lessons or 0,
            len(lessons),
        )
        total_ready = sum(1 for l in lessons if l.is_published and active)
        lesson_map = {l.lesson_number: l for l in lessons}

        if is_known_topic:
            icon = TOPIC_META[course.code][1]
        elif is_hsk:
            icon = "📘" if "2" in code_upper or "2" in level_upper else ("📗" if "3" in code_upper or "3" in level_upper else "📚")
        else:
            icon = "🎯"

        category = "hsk" if is_hsk else "topic"

        out.append(
            {
                "id": course.id,
                "code": course.code,
                "title": course.title,
                "description": course.description or "",
                "category": category,
                "icon": icon,
                "planned_lessons": planned,
                "published_lessons": total_ready,
                "total_created": len(lessons),
                "is_active": active,
                "status": "available" if total_ready else "preparing",
                "lessons": [
                    {
                        "lesson_number": n,
                        # Only return content title/ID for published AND active lessons.
                        "id": lesson_map[n].id
                        if n in lesson_map and active and lesson_map[n].is_published
                        else None,
                        "title": public_lesson_title(db, lesson_map[n])
                        if n in lesson_map and active and lesson_map[n].is_published
                        else f"Bài {n} · Chờ Teacher duyệt",
                        "estimated_minutes": lesson_map[n].estimated_minutes
                        if n in lesson_map and active and lesson_map[n].is_published
                        else None,
                        "available": bool(
                            n in lesson_map and active and lesson_map[n].is_published
                        ),
                    }
                    for n in range(1, planned + 1)
                ],
            }
        )

    if not any(c["code"].upper().startswith("HSK2") for c in out):
        out.append(
            {
                "id": None,
                "code": "HSK2_PLANNED",
                "title": "HSK 2 — Đang chuẩn bị",
                "description": "Học liệu HSK 2 được Teacher bổ sung và duyệt sau.",
                "category": "hsk",
                "icon": "📘",
                "planned_lessons": 0,
                "published_lessons": 0,
                "total_created": 0,
                "is_active": False,
                "status": "preparing",
                "lessons": [],
            }
        )

    if not any(c["code"].upper().startswith("HSK3") for c in out):
        out.append(
            {
                "id": None,
                "code": "HSK3_PLANNED",
                "title": "HSK 3 — Đang chuẩn bị",
                "description": "Học liệu HSK 3 được Teacher bổ sung và duyệt sau.",
                "category": "hsk",
                "icon": "📗",
                "planned_lessons": 0,
                "published_lessons": 0,
                "total_created": 0,
                "is_active": False,
                "status": "preparing",
                "lessons": [],
            }
        )

    def _hsk_order(item: dict) -> int:
        code_up = (item.get("code") or "").upper()
        title_up = (item.get("title") or "").upper()
        for lvl in range(1, 10):
            if code_up.startswith(f"HSK{lvl}") or f"HSK {lvl}" in title_up:
                return lvl
        return 99

    topic_order = list(TOPIC_META)
    out.sort(
        key=lambda x: (
            0 if x["category"] == "hsk" else 1,
            _hsk_order(x)
            if x["category"] == "hsk"
            else (
                topic_order.index(x["code"])
                if x["code"] in TOPIC_META
                else (999 + (x["id"] or 0))
            ),
        )
    )

    return {
        "courses": out,
        "total_courses": len(out),
        "note": "Chỉ bài được xuất bản thuộc khóa đang kích hoạt mới mở được. Không trả học liệu bản nháp.",
    }
