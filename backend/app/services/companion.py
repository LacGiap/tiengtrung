"""Read the learner's last position and latest graded submissions."""
import re
import unicodedata
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, contains_eager

from app.models.course import Course
from app.models.lesson import Lesson
from app.models.listening import UserListeningResult
from app.models.quiz_history import QuizAttempt
from app.models.user_lesson_progress import UserLessonProgress
from app.services.hsk1_title_display_v1581 import public_lesson_title


def companion_lessons(db: Session, user_id: int, current_id: int | None = None):
    # Rank before filtering errors so a perfect retake retires the old reminder.
    latest = select(
        QuizAttempt.lesson_id, QuizAttempt.id, QuizAttempt.total_questions, QuizAttempt.correct_count,
        QuizAttempt.created_at, QuizAttempt.passed,
        func.row_number().over(partition_by=QuizAttempt.lesson_id,
                               order_by=(QuizAttempt.created_at.desc(), QuizAttempt.id.desc())).label("rank"),
    ).where(QuizAttempt.user_id == user_id).subquery()
    p, listening = UserLessonProgress, UserListeningResult
    stmt = (select(Lesson, p, listening, latest.c.id, latest.c.total_questions, latest.c.correct_count,
                   latest.c.created_at, latest.c.passed)
            .join(Lesson.course).options(contains_eager(Lesson.course))
            .outerjoin(p, and_(p.lesson_id == Lesson.id, p.user_id == user_id))
            .outerjoin(listening, and_(listening.lesson_id == Lesson.id, listening.user_id == user_id))
            .outerjoin(latest, and_(latest.c.lesson_id == Lesson.id, latest.c.rank == 1))
            .where(Course.is_active.is_(True), Lesson.is_published.is_(True),
                   or_(p.id.is_not(None), listening.id.is_not(None), latest.c.id.is_not(None), Lesson.id == current_id)))
    lessons = []
    for lesson, progress, heard, attempt_id, total, correct, tested, passed in db.execute(stmt):
        dates = [v for v in (tested, heard.updated_at if heard else None, progress.updated_at if progress else None) if v]
        completed = bool(passed or (progress and (progress.status == "completed" or progress.progress_percent >= 100)))
        lessons.append({
            "id": lesson.id, "number": lesson.lesson_number, "title": public_lesson_title(db, lesson),
            "course": lesson.course.title, "course_id": lesson.course_id, "completed": completed,
            "percent": progress.progress_percent if progress else (100 if passed else 0),
            "stage_key": progress.stage_key if progress else None, "stage_label": progress.stage_label if progress else None,
            "started": bool(attempt_id or heard or (progress and (progress.stage_key or progress.progress_percent or progress.started_at))),
            "last_seen": max(dates).isoformat() if dates else "",
            "quiz": {"id": attempt_id, "total": total, "wrong": total - correct, "at": tested.isoformat()} if attempt_id else None,
            "listening": {"score": heard.latest_score, "total": heard.latest_total,
                          "wrong": heard.latest_total - heard.latest_correct if heard.latest_total is not None and heard.latest_correct is not None else None,
                          "at": heard.updated_at.isoformat()} if heard else None,
        })
    return sorted(lessons, key=lambda item: (item["last_seen"], item["id"]), reverse=True)


def companion_summary(lessons, current_id=None):
    def review_time(item):
        return max((result["at"] for result in (item["quiz"], item["listening"])
                    if result and result["wrong"]), default="")
    review = max(lessons, key=review_time, default=None)
    return {
        "current": next((item for item in lessons if item["id"] == current_id), None),
        "resume": next((item for item in lessons if item["started"] and not item["completed"]), None),
        "review": review if review and review_time(review) else None,
    }


def folded(text):
    return "".join(c for c in unicodedata.normalize("NFD", text.lower().replace("đ", "d")) if not unicodedata.combining(c))


def tutor_context(lessons, current_id, message):
    summary = companion_summary(lessons, current_id)
    q = folded(message)
    numbered = re.search(r"\bbai\s+(?:so\s+)?(\d+)\b", q)
    selected = summary["current"]
    if numbered:
        options = [item for item in lessons if item["number"] == int(numbered[1])]
        named = [item for item in options if folded(item["course"]) in q]
        same_course = [item for item in options if selected and item["course_id"] == selected["course_id"]]
        options = named or same_course or options
        if len(options) > 1:
            return summary, None, "Cậu muốn xem bài này của khóa nào? " + " · ".join(item["course"] for item in options)
        selected = next(iter(options), None)
    wants_resume = any(phrase in q for phrase in ("hoc do", "hoc dang do", "hoc tiep bai nao", "dang hoc bai nao"))
    wants_stats = any(phrase in q for phrase in ("bao nhieu loi", "bao nhieu cau sai", "sai bao nhieu", "may loi", "may cau sai", "thong ke", "ket qua gan nhat"))
    if wants_resume and not numbered:
        item = summary["resume"]
        answer = (f"Cậu đang học dở Bài {item['number']} · {item['title']} ({item['course']}). "
                  f"Tiến độ đã lưu là {item['percent']}%." if item else "Tớ chưa thấy bài đang học dở trong tiến độ đã lưu.")
        if item and item["stage_label"]:
            answer += f" Lần trước cậu dừng ở phần “{item['stage_label']}”."
        return summary, item, answer
    if not numbered and not selected:
        review_intent = wants_stats or any(word in q for word in ("loi sai", "on lai", "cau sai"))
        selected = (summary["review"] if review_intent else summary["resume"]) or next(iter(lessons), None)
    if wants_stats:
        if not selected:
            return summary, None, "Tớ chưa có kết quả đã lưu cho bài cậu hỏi."
        quiz, heard = selected["quiz"], selected["listening"]
        lines = [f"Bài {selected['number']} · {selected['title']} ({selected['course']})"]
        lines.append(f"Quiz gần nhất: sai {quiz['wrong']}/{quiz['total']} câu." if quiz else "Quiz: chưa có lần nộp nào.")
        if heard and heard["wrong"] is not None:
            lines.append(f"Luyện nghe gần nhất: sai {heard['wrong']}/{heard['total']} câu.")
        elif heard:
            lines.append(f"Luyện nghe: đạt {heard['score']}%. Lần nộp cũ chưa lưu số câu sai.")
        else:
            lines.append("Luyện nghe: chưa có lần nộp nào.")
        return summary, selected, "\n".join(lines)
    return summary, selected, None
