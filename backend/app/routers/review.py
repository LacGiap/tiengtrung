from datetime import (
    datetime,
    timedelta,
    timezone,
)

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    status,
)
from sqlalchemy import (
    func,
    select,
    text,
)
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user
from app.db.database import engine, get_db

from app.models.course import Course
from app.models.lesson import Lesson
from app.models.quiz_history import QuizAttempt
from app.models.user import User
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import (
    UserLessonSectionProgress,
)
from app.models.user_vocabulary_review import (
    UserVocabularyReview,
)
from app.models.vocabulary import Vocabulary

from app.schemas.review import (
    DueVocabularyReviewResponse,
    VocabularyReviewAnswerRequest,
    VocabularyReviewResponse,
    VocabularyReviewStatsResponse,
)


router = APIRouter(
    prefix="/review",
    tags=["Ôn tập"],
)

try:
    with engine.begin() as _conn:
        _conn.execute(
            text(
                "ALTER TABLE user_vocabulary_reviews "
                "ADD COLUMN IF NOT EXISTS ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5"
            )
        )
except Exception:
    pass


# =========================================
# HELPER: ĐƯA TỪ ĐÃ HỌC VÀO HỆ THỐNG ÔN
# =========================================

def sync_review_words(
    current_user: User,
    db: Session,
) -> None:
    """
    Đồng bộ toàn bộ từ vựng từ các bài mà người dùng đã học hoặc đang học
    (dựa trên UserLessonProgress, UserLessonSectionProgress và QuizAttempt).
    """

    lesson_ids_from_progress = db.scalars(
        select(UserLessonProgress.lesson_id).where(
            UserLessonProgress.user_id == current_user.id,
            (UserLessonProgress.progress_percent > 0)
            | (UserLessonProgress.status.in_(["in_progress", "completed"])),
        )
    ).all()

    lesson_ids_from_sections = db.scalars(
        select(UserLessonSectionProgress.lesson_id).where(
            UserLessonSectionProgress.user_id == current_user.id,
            UserLessonSectionProgress.completed.is_(True),
        )
    ).all()

    lesson_ids_from_quizzes = db.scalars(
        select(QuizAttempt.lesson_id).where(
            QuizAttempt.user_id == current_user.id,
        )
    ).all()

    studied_lesson_ids = set(lesson_ids_from_progress) | set(lesson_ids_from_sections) | set(lesson_ids_from_quizzes)
    if not studied_lesson_ids:
        return

    learned_vocabularies = db.scalars(
        select(Vocabulary)
        .where(Vocabulary.lesson_id.in_(studied_lesson_ids))
        .order_by(
            Vocabulary.lesson_id,
            Vocabulary.order_index,
        )
    ).all()

    if not learned_vocabularies:
        return

    vocabulary_ids = [
        word.id
        for word in learned_vocabularies
    ]

    existing_reviews = db.scalars(
        select(UserVocabularyReview).where(
            UserVocabularyReview.user_id
            == current_user.id,
            UserVocabularyReview.vocabulary_id
            .in_(vocabulary_ids),
        )
    ).all()

    existing_ids = {
        item.vocabulary_id
        for item in existing_reviews
    }

    now = datetime.now(
        timezone.utc
    )

    changed = False

    for word in learned_vocabularies:
        if word.id in existing_ids:
            continue

        db.add(
            UserVocabularyReview(
                user_id=current_user.id,
                vocabulary_id=word.id,
                status="learning",
                review_count=0,
                correct_streak=0,
                interval_days=1,
                next_review_at=now,
            )
        )

        changed = True

    if changed:
        db.commit()


# =========================================
# HELPER: TÍNH KHOẢNG ÔN TIẾP THEO
# =========================================

def calculate_next_review(
    review: UserVocabularyReview,
    quality: int,
):
    """
    SM-2 Spaced Repetition with Ease Factor (EF in [1.3, 3.2]).
    quality:
      0 = Quên (Again): reset streak -> 0, interval -> 1 ngày, giảm EF mạnh (-0.30)
      1 = Khó (Hard): tách biệt hoàn toàn với Quên — giữ chuỗi tối thiểu, tăng chậm 1.2x, giảm EF nhẹ (-0.15)
      2 = Nhớ (Good): nhân theo Ease Factor SM-2 chuẩn (2 -> 4 -> round(interval * EF))
      3 = Rất dễ (Easy): tăng mạnh khoảng cách (round(interval * EF * 1.3)), tăng EF (+0.15)
    """
    current_ef = float(getattr(review, "ease_factor", None) or 2.5)
    current_ef = max(1.3, min(3.2, current_ef))
    current_interval = max(1, int(review.interval_days or 1))
    current_streak = max(0, int(review.correct_streak or 0))
    review_count = max(0, int(review.review_count or 0))

    if quality == 0:
        next_streak = 0
        next_interval = 1
        next_ef = round(max(1.3, current_ef - 0.30), 2)
        next_status = "learning"

    elif quality == 1:
        next_streak = max(1, current_streak) if current_streak > 0 else 0
        next_interval = (
            1 if review_count == 0 else max(2, round(current_interval * 1.2))
        )
        next_ef = round(max(1.3, current_ef - 0.15), 2)
        next_status = "reviewing" if next_interval >= 2 else "learning"

    elif quality == 2:
        next_streak = current_streak + 1
        if review_count == 0:
            next_interval = 2
        elif current_interval <= 2:
            next_interval = 4
        else:
            next_interval = max(4, round(current_interval * current_ef))
        next_ef = round(min(3.2, max(1.3, current_ef)), 2)
        next_status = (
            "mastered"
            if (next_streak >= 4 and next_interval >= 14)
            else "reviewing"
        )

    else:
        next_streak = current_streak + 1
        next_ef = round(min(3.2, current_ef + 0.15), 2)
        if review_count == 0:
            next_interval = 4
        elif current_interval <= 2:
            next_interval = 6
        else:
            next_interval = max(6, round(current_interval * next_ef * 1.3))
        next_status = (
            "mastered"
            if (next_streak >= 3 and next_interval >= 14)
            else "reviewing"
        )

    return (
        next_streak,
        next_interval,
        next_status,
        next_ef,
    )


# =========================================
# TỪ ĐẾN HẠN ÔN
# =========================================

@router.get(
    "/due",
    response_model=list[
        DueVocabularyReviewResponse
    ],
)
def get_due_reviews(
    limit: int = Query(
        default=20,
        ge=1,
        le=100,
    ),
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    sync_review_words(
        current_user,
        db,
    )

    now = datetime.now(
        timezone.utc
    )

    rows = db.execute(
        select(
            UserVocabularyReview,
            Vocabulary,
            Lesson,
        )
        .join(
            Vocabulary,
            Vocabulary.id
            == UserVocabularyReview.vocabulary_id,
        )
        .join(
            Lesson,
            Lesson.id
            == Vocabulary.lesson_id,
        )
        .where(
            UserVocabularyReview.user_id
            == current_user.id,
            UserVocabularyReview.next_review_at
            <= now,
        )
        .order_by(
            UserVocabularyReview.next_review_at,
            Lesson.lesson_number,
            Vocabulary.order_index,
        )
        .limit(limit)
    ).all()

    return [
        DueVocabularyReviewResponse(
            review_id=review.id,
            vocabulary_id=word.id,
            lesson_id=lesson.id,
            lesson_number=lesson.lesson_number,
            hanzi=word.hanzi,
            pinyin=word.pinyin,
            meaning_vi=word.meaning_vi,
            example_hanzi=word.example_hanzi,
            example_pinyin=word.example_pinyin,
            example_meaning_vi=word.example_meaning_vi,
            status=review.status,
            review_count=review.review_count,
            correct_streak=review.correct_streak,
            interval_days=review.interval_days,
            next_review_at=review.next_review_at,
        )
        for (
            review,
            word,
            lesson,
        ) in rows
    ]


# =========================================
# TRẢ LỜI MỘT TỪ ÔN TẬP
# =========================================

@router.post(
    "/vocabularies/{vocabulary_id}/answer",
    response_model=VocabularyReviewResponse,
)
def answer_vocabulary_review(
    vocabulary_id: int,
    data: VocabularyReviewAnswerRequest,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    sync_review_words(
        current_user,
        db,
    )

    review = db.scalar(
        select(UserVocabularyReview)
        .where(
            UserVocabularyReview.user_id
            == current_user.id,
            UserVocabularyReview.vocabulary_id
            == vocabulary_id,
        )
        .with_for_update()
    )

    if not review:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                "Từ này chưa nằm trong "
                "danh sách ôn tập của bạn."
            ),
        )

    (
        next_streak,
        next_interval,
        next_status,
        next_ef,
    ) = calculate_next_review(
        review,
        data.quality,
    )

    now = datetime.now(
        timezone.utc
    )

    review.review_count += 1
    review.correct_streak = (
        next_streak
    )
    review.interval_days = (
        next_interval
    )
    review.ease_factor = next_ef
    review.status = (
        next_status
    )
    review.last_reviewed_at = now
    review.next_review_at = (
        now
        + timedelta(
            days=next_interval
        )
    )

    db.commit()
    db.refresh(review)

    return review


# =========================================
# THỐNG KÊ ÔN TẬP
# =========================================

@router.get(
    "/stats",
    response_model=VocabularyReviewStatsResponse,
)
def get_review_stats(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    sync_review_words(
        current_user,
        db,
    )

    now = datetime.now(
        timezone.utc
    )

    total_learning = db.scalar(
        select(
            func.count(
                UserVocabularyReview.id
            )
        )
        .where(
            UserVocabularyReview.user_id
            == current_user.id
        )
    ) or 0

    due_now = db.scalar(
        select(
            func.count(
                UserVocabularyReview.id
            )
        )
        .where(
            UserVocabularyReview.user_id
            == current_user.id,
            UserVocabularyReview.next_review_at
            <= now,
        )
    ) or 0

    mastered = db.scalar(
        select(
            func.count(
                UserVocabularyReview.id
            )
        )
        .where(
            UserVocabularyReview.user_id
            == current_user.id,
            UserVocabularyReview.status
            == "mastered",
        )
    ) or 0

    return VocabularyReviewStatsResponse(
        total_learning=total_learning,
        due_now=due_now,
        mastered=mastered,
    )


# =========================================
# THƯ VIỆN ÔN TẬP THEO BÀI ĐÃ HỌC CỦA NGƯỜI DÙNG
# =========================================

@router.get("/library")
def get_review_library(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Trả về toàn bộ từ vựng ôn tập lấy từ các bài người dùng đã/đang học,
    kèm danh sách bài học để lọc và trạng thái SRS của từng từ.
    """
    sync_review_words(current_user, db)

    now = datetime.now(timezone.utc)

    rows = db.execute(
        select(UserVocabularyReview, Vocabulary, Lesson, Course)
        .join(Vocabulary, Vocabulary.id == UserVocabularyReview.vocabulary_id)
        .join(Lesson, Lesson.id == Vocabulary.lesson_id)
        .outerjoin(Course, Course.id == Lesson.course_id)
        .where(UserVocabularyReview.user_id == current_user.id)
        .order_by(
            Lesson.course_id.asc(),
            Lesson.lesson_number.asc(),
            Vocabulary.order_index.asc(),
        )
    ).all()

    progress_rows = db.scalars(
        select(UserLessonProgress).where(
            UserLessonProgress.user_id == current_user.id
        )
    ).all()
    progress_map = {p.lesson_id: p for p in progress_rows}

    lesson_map: dict[int, dict] = {}
    items = []
    due_now = 0
    mastered = 0

    for review, word, lesson, course in rows:
        next_at = review.next_review_at
        if next_at and next_at.tzinfo is None:
            next_at = next_at.replace(tzinfo=timezone.utc)
        is_due = bool(next_at is None or next_at <= now)
        if is_due:
            due_now += 1
        if review.status == "mastered":
            mastered += 1

        if lesson.id not in lesson_map:
            lp = progress_map.get(lesson.id)
            lesson_map[lesson.id] = {
                "lesson_id": lesson.id,
                "lesson_number": lesson.lesson_number,
                "lesson_title": lesson.title,
                "course_title": course.title if course else "HSK 1",
                "progress_percent": lp.progress_percent if lp else 0,
                "total_words": 0,
                "due_words": 0,
                "mastered_words": 0,
            }

        lesson_map[lesson.id]["total_words"] += 1
        if is_due:
            lesson_map[lesson.id]["due_words"] += 1
        if review.status == "mastered":
            lesson_map[lesson.id]["mastered_words"] += 1

        items.append({
            "review_id": review.id,
            "vocabulary_id": word.id,
            "lesson_id": lesson.id,
            "lesson_number": lesson.lesson_number,
            "lesson_title": lesson.title,
            "course_title": course.title if course else "HSK 1",
            "hanzi": word.hanzi,
            "pinyin": word.pinyin,
            "meaning_vi": word.meaning_vi,
            "example_hanzi": word.example_hanzi,
            "example_pinyin": word.example_pinyin,
            "example_meaning_vi": word.example_meaning_vi,
            "status": review.status,
            "review_count": review.review_count,
            "correct_streak": review.correct_streak,
            "interval_days": review.interval_days,
            "next_review_at": review.next_review_at.isoformat() if review.next_review_at else now.isoformat(),
            "is_due": is_due,
        })

    # Prioritize due words first, then learning/weak words
    items.sort(key=lambda x: (not x["is_due"], x["correct_streak"], x["lesson_number"]))

    return {
        "stats": {
            "total_learning": len(items),
            "due_now": due_now,
            "mastered": mastered,
        },
        "lessons": list(lesson_map.values()),
        "items": items,
    }
