"""Smart Notification Center combining 5 real-time personalized streams:
1. Lesson continuation & next-lesson unlock (`progress`)
2. Spaced Repetition (SRS) due vocabulary reminders (`srs`)
3. Streak preservation, coin milestones & Koala outfit unlocks (`gamification`)
4. AI Tutor 小语 personalized mistake review suggestions (`ai_tutor`)
5. Teacher announcements, newly published lessons & new situational videos (`teacher`)
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import Base, engine, get_db
from app.models.course import Course
from app.models.gamification import UserGamification
from app.models.hsk_exam import HskExam
from app.models.lesson import Lesson
from app.models.notification import TeacherAnnouncement, UserNotificationRead
from app.models.quiz_history import QuizAttempt, QuizAttemptAnswer
from app.models.user import User
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.vocabulary import Vocabulary
from app.routers.gamification import KOALA_SKINS_CATALOG
from app.routers.video_learning import _load_index as load_video_index

try:
    Base.metadata.create_all(
        bind=engine,
        tables=[TeacherAnnouncement.__table__, UserNotificationRead.__table__],
    )
except Exception:
    pass

router = APIRouter(prefix="/notifications", tags=["Thông báo thông minh"])

NotificationCategory = Literal["progress", "srs", "gamification", "ai_tutor", "teacher"]


class NotificationItemOut(BaseModel):
    key: str
    category: NotificationCategory
    badge_label: str
    title: str
    message: str
    action_url: str
    action_label: str
    created_at: str
    is_read: bool
    priority: int = 50


class NotificationsListOut(BaseModel):
    unread_count: int
    total_count: int
    items: list[NotificationItemOut]


class MarkReadRequest(BaseModel):
    key: str = Field(min_length=1, max_length=180)


class MarkAllReadRequest(BaseModel):
    keys: list[str] = Field(default_factory=list)


class CreateAnnouncementRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: str = Field(min_length=2, max_length=200)
    message: str = Field(min_length=2, max_length=1200)
    action_url: str | None = Field(default="/dashboard", max_length=300)
    action_label: str | None = Field(default="Xem ngay", max_length=80)


def _require_teacher_or_admin(user: User) -> None:
    if (user.role or "").lower() not in ("teacher", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ giảng viên hoặc quản trị viên mới có quyền gửi thông báo lớp học.",
        )


def _iso_or_now(dt: datetime | None, fallback_now: datetime) -> str:
    if dt is None:
        return fallback_now.isoformat()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).isoformat()
    return dt.isoformat()


def _parse_unlocked_skins(raw: str | None) -> set[str]:
    if not raw:
        return {"default", "student"}
    try:
        arr = json.loads(raw)
        if isinstance(arr, list):
            return {"default", *(str(x) for x in arr)}
    except Exception:
        pass
    return {"default", "student"}


@router.get("", response_model=NotificationsListOut)
def list_my_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    today_str = date.today().isoformat()

    read_keys: set[str] = set(
        db.scalars(
            select(UserNotificationRead.notification_key).where(
                UserNotificationRead.user_id == current_user.id
            )
        ).all()
    )

    raw_items: list[dict] = []

    is_teacher_or_admin = (current_user.role or "").strip().lower() in ("teacher", "admin")

    # ------------------------------------------------------------------
    # 1. PROGRESS: Lesson in progress (including mid-stage position) OR next lesson
    # ------------------------------------------------------------------
    in_progress_filter = [
        UserLessonProgress.user_id == current_user.id,
        or_(
            (UserLessonProgress.status != "completed") & (UserLessonProgress.progress_percent < 100),
            UserLessonProgress.stage_key.is_not(None)
            & ~UserLessonProgress.stage_key.in_(["finish", ""]),
        ),
    ]
    if not is_teacher_or_admin:
        in_progress_filter.extend([Lesson.is_published.is_(True), Course.is_active.is_(True)])

    in_progress_rows = db.execute(
        select(UserLessonProgress, Lesson, Course)
        .join(Lesson, Lesson.id == UserLessonProgress.lesson_id)
        .join(Course, Course.id == Lesson.course_id)
        .where(*in_progress_filter)
        .order_by(desc(UserLessonProgress.updated_at))
        .limit(2)
    ).all()

    if in_progress_rows:
        for prog, lesson, course in in_progress_rows:
            raw_pct = int(prog.progress_percent or 0)
            if raw_pct >= 100 and prog.stage_key and prog.stage_key != "finish":
                pct_label = f"đang xem lại phần “{prog.stage_label or prog.stage_key}”"
            elif raw_pct > 0:
                stage_suffix = f" · đang dừng ở “{prog.stage_label}”" if prog.stage_label else ""
                pct_label = f"đã học {raw_pct}%{stage_suffix}"
            else:
                stage_suffix = f"phần “{prog.stage_label}”" if prog.stage_label else "phần mở đầu"
                pct_label = f"đang dừng ở {stage_suffix}"

            stage_token = (prog.stage_key or str(raw_pct // 20)).replace(" ", "_")
            key = f"progress:resume:{lesson.id}:{stage_token}"
            raw_items.append(
                {
                    "key": key,
                    "category": "progress",
                    "badge_label": "Học tiếp",
                    "title": f"Đang học dở {course.level} · Bài {lesson.lesson_number}: {lesson.title}",
                    "message": f"Bạn {pct_label}. Nhấn vào đây để quay lại học tiếp ngay!",
                    "action_url": f"/learn/{lesson.id}",
                    "action_label": "Học tiếp →",
                    "created_at": _iso_or_now(prog.updated_at, now),
                    "priority": 99,
                }
            )
    else:
        completed_ids = set(
            db.scalars(
                select(UserLessonProgress.lesson_id).where(
                    UserLessonProgress.user_id == current_user.id,
                    (UserLessonProgress.status == "completed")
                    | (UserLessonProgress.progress_percent >= 100),
                )
            ).all()
        )
        next_lesson_row = db.execute(
            select(Lesson, Course)
            .join(Course, Course.id == Lesson.course_id)
            .where(
                Lesson.is_published.is_(True),
                Course.is_active.is_(True),
                ~Lesson.id.in_(completed_ids) if completed_ids else True,
            )
            .order_by(Course.id.asc(), Lesson.lesson_number.asc())
            .limit(1)
        ).first()
        if next_lesson_row:
            next_lesson, next_course = next_lesson_row
            key = f"progress:next:{next_lesson.id}"
            title_prefix = "Bài học tiếp theo" if completed_ids else "Bắt đầu hành trình tiếng Trung"
            raw_items.append(
                {
                    "key": key,
                    "category": "progress",
                    "badge_label": "Lộ trình",
                    "title": f"{title_prefix}: {next_course.level} · Bài {next_lesson.lesson_number}",
                    "message": f"Bài “{next_lesson.title}” đã sẵn sàng. Dành {next_lesson.estimated_minutes or 15} phút chinh phục ngay nhé!",
                    "action_url": f"/learn/{next_lesson.id}",
                    "action_label": "Vào bài học →",
                    "created_at": now.isoformat(),
                    "priority": 88,
                }
            )

    # ------------------------------------------------------------------
    # 2. SRS VOCABULARY REVIEW: Words due today
    # ------------------------------------------------------------------
    due_words = db.execute(
        select(Vocabulary.hanzi)
        .join(UserVocabularyReview, UserVocabularyReview.vocabulary_id == Vocabulary.id)
        .where(
            UserVocabularyReview.user_id == current_user.id,
            UserVocabularyReview.next_review_at <= now,
        )
        .order_by(UserVocabularyReview.next_review_at.asc())
        .limit(30)
    ).scalars().all()

    if due_words:
        due_count = len(due_words)
        preview = ", ".join(due_words[:4])
        suffix = "..." if due_count > 4 else ""
        raw_items.append(
            {
                "key": f"srs:due:{today_str}:{due_count}",
                "category": "srs",
                "badge_label": "Ôn từ SRS",
                "title": f"Có {due_count} từ vựng đến hạn ôn tập hôm nay",
                "message": f"Ôn lại đúng thời điểm vàng giúp nhớ từ lâu gấp 3 lần ({preview}{suffix}).",
                "action_url": "/review",
                "action_label": "Ôn từ ngay →",
                "created_at": now.isoformat(),
                "priority": 90,
            }
        )

    # ------------------------------------------------------------------
    # 3. GAMIFICATION: Streak reminder + Affordable new Koala outfit
    # ------------------------------------------------------------------
    gam = db.scalar(
        select(UserGamification).where(UserGamification.user_id == current_user.id)
    )
    if gam:
        streak = max(1, int(gam.streak_days or 1))
        raw_items.append(
            {
                "key": f"gam:streak:{today_str}:{streak}",
                "category": "gamification",
                "badge_label": f"🔥 {streak} ngày",
                "title": f"Giữ vững chuỗi {streak} ngày học liên tiếp!",
                "message": f"Bạn đang sở hữu {gam.coins:,} Xu Koala. Hoàn thành thêm bài học hoặc trò chơi để bứt phá bảng xếp hạng tuần!",
                "action_url": "/leaderboard",
                "action_label": "Xem BXH →",
                "created_at": _iso_or_now(gam.updated_at, now),
                "priority": 70,
            }
        )

        owned = _parse_unlocked_skins(gam.unlocked_skins_json)
        affordable_skins = [
            s
            for s in KOALA_SKINS_CATALOG
            if s["id"] not in owned and 0 < int(s["price"]) <= int(gam.coins or 0)
        ]
        if affordable_skins:
            best_skin = sorted(affordable_skins, key=lambda x: int(x["price"]), reverse=True)[0]
            raw_items.append(
                {
                    "key": f"gam:skin-ready:{best_skin['id']}",
                    "category": "gamification",
                    "badge_label": "Tủ đồ Koala",
                    "title": f"Đủ Xu mở khóa trang phục “{best_skin['name']}”!",
                    "message": f"Bạn đang có {gam.coins:,} Xu — đủ để đổi bộ “{best_skin['name']}” ({best_skin['price']} Xu) cho Koala 小语 rồi đó!",
                    "action_url": "/shop",
                    "action_label": "Mở Tủ đồ →",
                    "created_at": _iso_or_now(gam.updated_at, now),
                    "priority": 78,
                }
            )

    # ------------------------------------------------------------------
    # 4. AI TUTOR 小语: Mistake review from recent quiz attempts + Speaking invite
    # ------------------------------------------------------------------
    latest_wrong_attempt = db.execute(
        select(QuizAttempt, Lesson)
        .join(Lesson, Lesson.id == QuizAttempt.lesson_id)
        .where(
            QuizAttempt.user_id == current_user.id,
            QuizAttempt.correct_count < QuizAttempt.total_questions,
        )
        .order_by(desc(QuizAttempt.created_at))
        .limit(1)
    ).first()

    if latest_wrong_attempt:
        attempt, wrong_lesson = latest_wrong_attempt
        wrong_count = max(1, int(attempt.total_questions - attempt.correct_count))
        sample_wrong = db.scalar(
            select(QuizAttemptAnswer.question_snapshot)
            .where(
                QuizAttemptAnswer.attempt_id == attempt.id,
                QuizAttemptAnswer.is_correct.is_(False),
            )
            .limit(1)
        )
        snippet = f" (VD: “{sample_wrong[:48]}...”)" if sample_wrong else ""
        raw_items.append(
            {
                "key": f"ai:mistake:attempt:{attempt.id}",
                "category": "ai_tutor",
                "badge_label": "Gia sư 小语",
                "title": f"小语 gợi ý ôn lại {wrong_count} câu dễ nhầm ở Bài {wrong_lesson.lesson_number}",
                "message": f"Trong lần kiểm tra “{wrong_lesson.title}” gần đây bạn còn nhầm {wrong_count} câu{snippet}. Luyện lại 2 phút để nắm chắc 100% nhé!",
                "action_url": "/adaptive-review",
                "action_label": "Ôn thích ứng →",
                "created_at": _iso_or_now(attempt.created_at, now),
                "priority": 84,
            }
        )
    else:
        raw_items.append(
            {
                "key": f"ai:speaking-invite:{today_str}",
                "category": "ai_tutor",
                "badge_label": "Gia sư 小语",
                "title": "Luyện phản xạ giao tiếp 3 phút cùng 小语 AI",
                "message": "Bấm gọi thoại tiếng Trung tự nhiên với 小语 để sửa phát âm và nhận thêm Xu thưởng mỗi ngày!",
                "action_url": "/speaking",
                "action_label": "Luyện nói ngay →",
                "created_at": now.isoformat(),
                "priority": 65,
            }
        )

    # ------------------------------------------------------------------
    # 5. TEACHER: Direct Teacher Announcements + Newly Published Lessons + Videos
    # ------------------------------------------------------------------
    announcements = db.scalars(
        select(TeacherAnnouncement).order_by(desc(TeacherAnnouncement.created_at)).limit(5)
    ).all()
    for ann in announcements:
        raw_items.append(
            {
                "key": f"teacher:ann:{ann.id}",
                "category": "teacher",
                "badge_label": f"📢 {ann.author_name}",
                "title": ann.title,
                "message": ann.message,
                "action_url": ann.action_url or "/dashboard",
                "action_label": ann.action_label or "Xem ngay →",
                "created_at": _iso_or_now(ann.created_at, now),
                "priority": 98,
            }
        )

    # For Teachers/Admins: surface newly created draft lessons right away so they can edit & publish
    if is_teacher_or_admin:
        recent_drafts = db.execute(
            select(Lesson, Course)
            .join(Course, Course.id == Lesson.course_id)
            .where(Lesson.is_published.is_(False))
            .order_by(desc(Lesson.id))
            .limit(2)
        ).all()
        for draft_lesson, draft_course in recent_drafts:
            raw_items.append(
                {
                    "key": f"teacher:draft-lesson:{draft_lesson.id}",
                    "category": "teacher",
                    "badge_label": "Bài nháp mới",
                    "title": f"Đã tạo nháp {draft_course.level} · Bài {draft_lesson.lesson_number}: {draft_lesson.title}",
                    "message": "Bài học mới đang ở trạng thái Nháp. Nhấn để biên tập nội dung và bấm Xuất bản cho học viên học!",
                    "action_url": f"/teacher/lessons/{draft_lesson.id}",
                    "action_label": "Biên tập & Xuất bản →",
                    "created_at": _iso_or_now(draft_lesson.created_at, now),
                    "priority": 96,
                }
            )

    # Newest published lessons (works regardless of whether published via toggle-publish or audit!)
    newest_published = db.execute(
        select(Lesson, Course)
        .join(Course, Course.id == Lesson.course_id)
        .where(Lesson.is_published.is_(True), Course.is_active.is_(True))
        .order_by(desc(Lesson.id))
        .limit(2)
    ).all()
    for pub_lesson, pub_course in newest_published:
        raw_items.append(
            {
                "key": f"teacher:pub-lesson:{pub_lesson.id}",
                "category": "teacher",
                "badge_label": "Bài giảng mới",
                "title": f"Bài học mới: {pub_course.level} · Bài {pub_lesson.lesson_number} — {pub_lesson.title}",
                "message": f"Khóa “{pub_course.title}” đã mở bài học này trên lộ trình. Nhấn để vào học ngay!",
                "action_url": f"/learn/{pub_lesson.id}",
                "action_label": "Mở bài học →",
                "created_at": _iso_or_now(pub_lesson.created_at, now),
                "priority": 82,
            }
        )

    try:
        videos = load_video_index()
        if isinstance(videos, list) and videos:
            latest_vid = videos[0]
            vid_id = str(latest_vid.get("id") or "latest")
            vid_title = str(latest_vid.get("title_vi") or "Video tình huống tiếng Trung")
            vid_created = str(latest_vid.get("created_at") or now.isoformat())
            raw_items.append(
                {
                    "key": f"teacher:video:{vid_id}",
                    "category": "teacher",
                    "badge_label": "Video mới",
                    "title": f"Video tình huống: {vid_title}",
                    "message": "Xem video kèm phụ đề song ngữ Trung – Việt, nghe phát âm từng câu và lưu từ mới vào bộ thẻ của bạn.",
                    "action_url": "/videos",
                    "action_label": "Xem video →",
                    "created_at": vid_created,
                    "priority": 72,
                }
            )
    except Exception:
        pass

    # Latest published HSK mock exam (or draft exam reminder for teachers)
    try:
        latest_exam = db.scalar(
            select(HskExam)
            .where(HskExam.is_published.is_(True))
            .order_by(desc(HskExam.updated_at), desc(HskExam.id))
            .limit(1)
        )
        if latest_exam is not None:
            raw_items.append(
                {
                    "key": f"teacher:hsk_exam:{latest_exam.id}",
                    "category": "teacher",
                    "badge_label": f"Đề thi {latest_exam.level}",
                    "title": f"Thử sức: {latest_exam.title}",
                    "message": (
                        f"{latest_exam.question_count} câu hỏi · {latest_exam.duration_minutes} phút · "
                        f"Thang {latest_exam.total_score} điểm (đạt từ {latest_exam.passing_score}đ), có chữa đề chi tiết."
                    ),
                    "action_url": f"/exams/{latest_exam.id}",
                    "action_label": "Vào phòng thi →",
                    "created_at": _iso_or_now(latest_exam.updated_at or latest_exam.created_at, now),
                    "priority": 76,
                }
            )
    except Exception:
        pass

    # Attach read flags and sort: Unread first, then by priority descending
    enriched: list[NotificationItemOut] = []
    for item in raw_items:
        is_read = item["key"] in read_keys
        enriched.append(
            NotificationItemOut(
                **item,
                is_read=is_read,
            )
        )

    enriched.sort(key=lambda n: (n.is_read, -n.priority))
    unread_count = sum(1 for n in enriched if not n.is_read)

    return NotificationsListOut(
        unread_count=unread_count,
        total_count=len(enriched),
        items=enriched,
    )


@router.post("/read")
def mark_notification_read(
    payload: MarkReadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exists = db.scalar(
        select(UserNotificationRead.id).where(
            UserNotificationRead.user_id == current_user.id,
            UserNotificationRead.notification_key == payload.key,
        )
    )
    if not exists:
        db.add(
            UserNotificationRead(
                user_id=current_user.id,
                notification_key=payload.key,
            )
        )
        db.commit()
    return {"ok": True, "key": payload.key}


@router.post("/read-all")
def mark_all_notifications_read(
    payload: MarkAllReadRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    keys = [k.strip() for k in payload.keys if k and k.strip()][:50]
    if not keys:
        return {"ok": True, "marked": 0}

    existing = set(
        db.scalars(
            select(UserNotificationRead.notification_key).where(
                UserNotificationRead.user_id == current_user.id,
                UserNotificationRead.notification_key.in_(keys),
            )
        ).all()
    )
    added = 0
    for k in keys:
        if k not in existing:
            db.add(UserNotificationRead(user_id=current_user.id, notification_key=k))
            added += 1
    if added:
        db.commit()
    return {"ok": True, "marked": added}


@router.get("/announcements")
def list_teacher_announcements(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(TeacherAnnouncement).order_by(desc(TeacherAnnouncement.created_at)).limit(20)
    ).all()
    return [
        {
            "id": r.id,
            "author_name": r.author_name,
            "title": r.title,
            "message": r.message,
            "action_url": r.action_url,
            "action_label": r.action_label,
            "created_at": r.created_at.isoformat() if r.created_at else "",
        }
        for r in rows
    ]


@router.post("/announcements", status_code=status.HTTP_201_CREATED)
def create_teacher_announcement(
    payload: CreateAnnouncementRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    author_name = (current_user.full_name or "").strip() or "Giảng viên"
    ann = TeacherAnnouncement(
        author_id=current_user.id,
        author_name=author_name,
        title=payload.title,
        message=payload.message,
        action_url=payload.action_url or "/dashboard",
        action_label=payload.action_label or "Xem ngay →",
    )
    db.add(ann)
    db.commit()
    db.refresh(ann)
    return {
        "id": ann.id,
        "author_name": ann.author_name,
        "title": ann.title,
        "message": ann.message,
        "action_url": ann.action_url,
        "action_label": ann.action_label,
        "created_at": ann.created_at.isoformat() if ann.created_at else "",
    }


@router.delete("/announcements/{announcement_id}")
def delete_teacher_announcement(
    announcement_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_teacher_or_admin(current_user)
    ann = db.get(TeacherAnnouncement, announcement_id)
    if not ann:
        raise HTTPException(status_code=404, detail="Không tìm thấy thông báo.")
    db.delete(ann)
    db.commit()
    return {"deleted": announcement_id}
