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
)
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import get_db

from app.models.lesson import Lesson
from app.models.user import User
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


# =========================================
# HELPER: ĐƯA TỪ ĐÃ HỌC VÀO HỆ THỐNG ÔN
# =========================================

def sync_review_words(
    current_user: User,
    db: Session,
) -> None:
    """
    Tìm tất cả bài mà người dùng đã hoàn thành phần
    vocabulary, rồi tạo review row cho những từ chưa có.
    """

    learned_vocabularies = db.scalars(
        select(Vocabulary)
        .join(
            UserLessonSectionProgress,
            UserLessonSectionProgress.lesson_id
            == Vocabulary.lesson_id,
        )
        .where(
            UserLessonSectionProgress.user_id
            == current_user.id,
            UserLessonSectionProgress.section_key
            == "vocabulary",
            UserLessonSectionProgress.completed
            .is_(True),
        )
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
    quality:
    0 = Quên
    1 = Khó
    2 = Nhớ
    3 = Rất dễ
    """

    if quality == 0:
        next_streak = 0
        next_interval = 1
        next_status = "learning"

    elif quality == 1:
        next_streak = 0
        next_interval = 1
        next_status = "learning"

    elif quality == 2:
        next_streak = (
            review.correct_streak
            + 1
        )

        if review.review_count == 0:
            next_interval = 2
        elif review.interval_days <= 1:
            next_interval = 3
        else:
            next_interval = max(
                3,
                round(
                    review.interval_days
                    * 2
                ),
            )

        next_status = (
            "mastered"
            if (
                next_streak >= 4
                and next_interval >= 14
            )
            else "reviewing"
        )

    else:
        next_streak = (
            review.correct_streak
            + 1
        )

        if review.review_count == 0:
            next_interval = 4
        elif review.interval_days <= 1:
            next_interval = 4
        else:
            next_interval = max(
                4,
                round(
                    review.interval_days
                    * 2.5
                ),
            )

        next_status = (
            "mastered"
            if (
                next_streak >= 3
                and next_interval >= 14
            )
            else "reviewing"
        )

    return (
        next_streak,
        next_interval,
        next_status,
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
