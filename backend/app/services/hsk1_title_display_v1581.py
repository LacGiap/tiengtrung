"""V15.8.1 — display-only HSK1 titles from the actual scanned book.

Never updates Lesson.title or any progress/assessment/version rows.
Teacher can see canonical textbook titles, whereas students see them only
when an approved textbook version is actually active. Otherwise show the
legacy lesson title because its content may still be the older material.
"""
from __future__ import annotations

COURSE_CODE = "HSK1_ED_2026"
BOOK_TITLES = {
    1: ('AI小语，你好！', 'Xin chào AI Tiểu Ngữ!'),
    2: ('我叫李文', 'Mình tên là Lý Văn'),
    3: ('我是中国人', 'Mình là người Trung Quốc'),
    4: ('我有两个孩子', 'Chị có hai con'),
    5: ('今天我休息', 'Hôm nay anh được nghỉ'),
    6: ('你的手机号是多少？', 'Số điện thoại di động của bạn là bao nhiêu?'),
    7: ('我晚上六点半下班', 'Em tan làm lúc 6 rưỡi tối'),
    8: ('我爸爸也在医院工作', 'Bố em cũng làm việc ở bệnh viện'),
    9: ('我明天上午在学校学习', 'Sáng mai mình học ở trường'),
    10: ('这儿的苹果真便宜！', 'Táo ở đây rẻ thật!'),
    11: ('我读大学呢', 'Em đang học đại học'),
    12: ('昨天下雪了', 'Hôm qua tuyết rơi rồi'),
    13: ('请给我一杯茶', 'Cho tôi một cốc trà'),
    14: ('我看了一个电影', 'Mình đã xem một bộ phim'),
    15: ('大兴机场见！', 'Hẹn gặp ở sân bay Đại Hưng!'),
}


def book_title(payload: dict) -> str:
    """Candidate title copied from its signed, immutable proposal."""
    return f"{payload['title']} — {payload['title_vi']}"


def canonical_teacher_title(lesson) -> str:
    """Correct teacher catalog label; does not mutate the old lesson object."""
    if getattr(lesson.course, "code", None) != COURSE_CODE:
        return lesson.title
    entry = BOOK_TITLES.get(lesson.lesson_number)
    return f"{entry[0]} — {entry[1]}" if entry else lesson.title


def public_lesson_title(db, lesson) -> str:
    """Return a NEW HSK1 title only if a reviewed version is actively released."""
    if not lesson or not lesson.is_published or getattr(lesson.course, "code", None) != COURSE_CODE:
        return lesson.title
    # Delayed import avoids circular imports in the release/teacher routers.
    from app.services.hsk1_release_service import active_version
    version = active_version(db, lesson)
    if version is None:
        return lesson.title
    proposal = version.proposed_content
    canonical = BOOK_TITLES.get(lesson.lesson_number)
    if canonical != (proposal.get('title'), proposal.get('title_vi')):
        # Do not mislabel a book candidate that differs from the scanned source.
        return lesson.title
    return book_title(proposal)


def present_public_lesson(db, lesson):
    """Pydantic response override, not an ORM mutation/commit."""
    display_title = public_lesson_title(db, lesson)
    if display_title == lesson.title:
        return lesson
    from app.schemas.lesson import LessonResponse
    return LessonResponse.model_validate(lesson).model_copy(update={"title": display_title})
