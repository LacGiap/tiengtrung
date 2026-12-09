from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import get_db

from app.models.course import Course
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.learning_event import LearningEvent
from app.models.listening import ListeningExercise, UserListeningResult
from app.models.quiz_history import QuizAttempt, QuizAttemptAnswer
from app.models.user import User
from app.models.user_lesson_progress import UserLessonProgress
from app.models.vocabulary import Vocabulary

from app.schemas.course import CourseResponse
from app.schemas.exercise import (
    ExerciseResponse,
    QuizResultItem,
    QuizResultResponse,
    QuizSubmitRequest,
)
from app.schemas.grammar_point import GrammarPointResponse
from app.schemas.lesson import LessonResponse
from app.services.hsk1_title_display_v1581 import present_public_lesson
from app.schemas.progress import (
    LessonProgressResponse,
    LessonProgressUpdate,
)
from app.schemas.vocabulary import VocabularyResponse
from sqlalchemy.orm import selectinload

from app.models.lesson_content import LessonSection
from app.schemas.lesson_content import LessonSectionResponse
from app.services.exercise_grading import grade_exercise_answer



class ListeningAnswerItem(BaseModel):
    listening_id: int
    answer: str


class ListeningSubmitRequest(BaseModel):
    answers: list[ListeningAnswerItem]


class LearningActivity(BaseModel):
    event_id: UUID
    kind: Literal["listen_play", "listen_hint", "quiz_retry"]
    listening_id: int | None = None


class LessonPosition(BaseModel):
    stage_key: str = Field(max_length=64, pattern=r"^(intro|writing|listening|quiz|finish|(vocab|dialogue|grammar):-?[0-9]+)$")
    stage_label: str = Field(min_length=1, max_length=200)


router = APIRouter(
    prefix="/learning",
    tags=["Học tập"],
)


# V15.1: all student-facing lesson reads/writes share the same publication gate.
# Teacher/Admin retain preview rights; draft content never leaks by guessing lesson ID.
def _viewable_lesson(db: Session, lesson_id: int, user: User) -> Lesson:
    lesson = db.get(Lesson, lesson_id)
    course = db.get(Course, lesson.course_id) if lesson else None
    role = (user.role or 'student').strip().lower()
    if not lesson or not course or (
        role not in {'teacher', 'admin'} and
        (not lesson.is_published or not course.is_active)
    ):
        raise HTTPException(status_code=404, detail='Không tìm thấy bài học đã xuất bản.')
    return lesson



@router.put("/lessons/{lesson_id}/position", status_code=204)
def save_lesson_position(lesson_id: int, data: LessonPosition,
                         current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _viewable_lesson(db, lesson_id, current_user)
    now = datetime.now(timezone.utc)
    position = data.model_dump()
    stmt = pg_insert(UserLessonProgress).values(
        user_id=current_user.id, lesson_id=lesson_id, progress_percent=0,
        status="in_progress", started_at=now, updated_at=now, **position,
    )
    db.execute(stmt.on_conflict_do_update(
        index_elements=["user_id", "lesson_id"], set_={**position, "updated_at": now},
        where=UserLessonProgress.updated_at <= now,
    ))
    db.commit()


@router.post("/lessons/{lesson_id}/activity", status_code=204)
def record_learning_activity(
    lesson_id: int,
    data: LearningActivity,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson = db.get(Lesson, lesson_id)
    course = db.get(Course, lesson.course_id) if lesson else None
    if not lesson or not course or (
        current_user.role not in {"teacher", "admin"}
        and (not lesson.is_published or not course.is_active)
    ):
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học.")
    if data.kind == "quiz_retry":
        if data.listening_id is not None:
            raise HTTPException(status_code=422, detail="Làm lại bài kiểm tra không có mã câu nghe.")
    else:
        item = db.get(ListeningExercise, data.listening_id) if data.listening_id else None
        if not item or item.lesson_id != lesson_id:
            raise HTTPException(status_code=404, detail="Không tìm thấy câu nghe trong bài.")

    db.execute(pg_insert(LearningEvent).values(
        id=data.event_id,
        user_id=current_user.id,
        lesson_id=lesson_id,
        listening_id=data.listening_id,
        kind=data.kind,
    ).on_conflict_do_nothing(index_elements=[LearningEvent.id]))
    db.commit()


# =========================================
# DANH SÁCH KHÓA HỌC
# =========================================

@router.get(
    "/courses",
    response_model=list[CourseResponse],
)
def get_courses(
    db: Session = Depends(get_db),
):
    courses = db.scalars(
        select(Course)
        .where(Course.is_active.is_(True))
        .order_by(Course.id)
    ).all()

    return courses


# =========================================
# CHI TIẾT KHÓA HỌC
# =========================================

@router.get(
    "/courses/{course_id}",
    response_model=CourseResponse,
)
def get_course(
    course_id: int,
    db: Session = Depends(get_db),
):
    course = db.get(
        Course,
        course_id,
    )

    if not course or not course.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy khóa học",
        )

    return course


# =========================================
# DANH SÁCH BÀI HỌC CỦA KHÓA HỌC
# =========================================

@router.get(
    "/courses/{course_id}/lessons",
    response_model=list[LessonResponse],
)
def get_course_lessons(
    course_id: int,
    db: Session = Depends(get_db),
):
    course = db.get(
        Course,
        course_id,
    )

    if not course or not course.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy khóa học",
        )

    lessons = db.scalars(
        select(Lesson)
        .where(
            Lesson.course_id == course_id,
            Lesson.is_published.is_(True),
        )
        .order_by(Lesson.lesson_number)
    ).all()

    return [present_public_lesson(db, lesson) for lesson in lessons]


# =========================================
# CHI TIẾT MỘT BÀI HỌC
# =========================================

@router.get(
    "/lessons/{lesson_id}",
    response_model=LessonResponse,
)
def get_lesson(
    lesson_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    return present_public_lesson(db, lesson)
# =========================================
# TỪ VỰNG CỦA BÀI HỌC
# =========================================

@router.get(
    "/lessons/{lesson_id}/vocabularies",
    response_model=list[VocabularyResponse],
)
def get_lesson_vocabularies(
    lesson_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    vocabularies = db.scalars(
        select(Vocabulary)
        .where(
            Vocabulary.lesson_id == lesson_id
        )
        .order_by(Vocabulary.order_index)
    ).all()

    return vocabularies


# =========================================
# NGỮ PHÁP CỦA BÀI HỌC
# =========================================

@router.get(
    "/lessons/{lesson_id}/grammar",
    response_model=list[GrammarPointResponse],
)
def get_lesson_grammar(
    lesson_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    grammar_points = db.scalars(
        select(GrammarPoint)
        .where(
            GrammarPoint.lesson_id == lesson_id
        )
        .order_by(GrammarPoint.order_index)
    ).all()

    return grammar_points
# =========================================
# TIẾN ĐỘ HỌC CỦA NGƯỜI DÙNG
# =========================================

@router.get(
    "/progress",
    response_model=list[LessonProgressResponse],
)
def get_my_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    progress_list = db.scalars(
        select(UserLessonProgress)
        .where(
            UserLessonProgress.user_id
            == current_user.id
        )
        .order_by(
            UserLessonProgress.lesson_id
        )
    ).all()

    return progress_list


@router.put(
    "/lessons/{lesson_id}/progress",
    response_model=LessonProgressResponse,
)
def update_lesson_progress(
    lesson_id: int,
    data: LessonProgressUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Ghi tiến độ an toàn khi nhiều yêu cầu cùng đến cho một học viên/bài.

    PROGRESS_CONFLICT_SAFE_V1: PostgreSQL INSERT ... ON CONFLICT DO NOTHING,
    sau đó khóa bản ghi bằng SELECT FOR UPDATE và chỉ tăng tiến độ.
    """
    lesson = _viewable_lesson(db, lesson_id, current_user)

    now = datetime.now(timezone.utc)
    requested_percent = max(0, min(100, data.progress_percent))
    initial_status = (
        "completed" if requested_percent == 100
        else "in_progress" if requested_percent > 0
        else "not_started"
    )

    # Atomic insert: hai request đồng thời không thể gây UniqueViolation.
    # Không tự ghi đè bản ghi hiện có; giữ nguyên dữ liệu học trước đó.
    insert_stmt = pg_insert(UserLessonProgress).values(
        user_id=current_user.id,
        lesson_id=lesson_id,
        status=initial_status,
        progress_percent=requested_percent,
        started_at=now if requested_percent > 0 else None,
        completed_at=now if requested_percent == 100 else None,
    )
    db.execute(
        insert_stmt.on_conflict_do_nothing(
            index_elements=[
                UserLessonProgress.user_id,
                UserLessonProgress.lesson_id,
            ]
        )
    )

    # Khóa bản ghi cho đến commit để các request tăng tiến độ tuần tự.
    progress = db.scalar(
        select(UserLessonProgress)
        .where(
            UserLessonProgress.user_id == current_user.id,
            UserLessonProgress.lesson_id == lesson_id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if progress is None:
        raise RuntimeError("Không đọc được tiến độ sau khi lưu")

    # Không cho bất kỳ request muộn nào hạ 100% xuống 20%.
    percent = max(int(progress.progress_percent or 0), requested_percent)
    if progress.status == "completed":
        percent = 100

    progress.progress_percent = percent
    progress.status = (
        "completed" if percent >= 100
        else "in_progress" if percent > 0
        else "not_started"
    )
    if percent > 0 and progress.started_at is None:
        progress.started_at = now
    if percent >= 100 and progress.completed_at is None:
        progress.completed_at = now

    db.commit()
    db.refresh(progress)
    return progress





# =========================================
# LUYỆN NGHE
# =========================================

@router.get(
    "/lessons/{lesson_id}/listening",
)
def get_lesson_listening(
    lesson_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    items = db.scalars(
        select(ListeningExercise)
        .where(
            ListeningExercise.lesson_id
            == lesson_id
        )
        .order_by(
            ListeningExercise.order_index
        )
    ).all()

    # Không trả correct_answer trước khi học viên nộp bài.
    return [
        {
            "id": item.id,
            "lesson_id": item.lesson_id,
            "audio_text": item.audio_text,
            "audio_pinyin": item.audio_pinyin,
            "audio_meaning": item.audio_meaning,
            "question": item.question,
            "options": item.options,
            "order_index": item.order_index,
        }
        for item in items
    ]


@router.get(
    "/lessons/{lesson_id}/listening/result",
)
def get_my_listening_result(
    lesson_id: int,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    result = db.scalar(
        select(UserListeningResult)
        .where(
            UserListeningResult.user_id
            == current_user.id,
            UserListeningResult.lesson_id
            == lesson_id,
        )
    )

    if not result:
        return {
            "lesson_id": lesson_id,
            "latest_score": None,
            "best_score": None,
            "attempts": 0,
        }

    return {
        "lesson_id": lesson_id,
        "latest_score": result.latest_score,
        "best_score": result.best_score,
        "attempts": result.attempts,
    }


@router.post(
    "/lessons/{lesson_id}/listening/submit",
)
def submit_lesson_listening(
    lesson_id: int,
    data: ListeningSubmitRequest,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    items = db.scalars(
        select(ListeningExercise)
        .where(
            ListeningExercise.lesson_id
            == lesson_id
        )
        .order_by(
            ListeningExercise.order_index
        )
    ).all()

    if not items:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bài học chưa có phần luyện nghe",
        )

    submitted = {
        item.listening_id: item.answer
        for item in data.answers
    }

    if submitted.keys() != {item.id for item in items}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bạn cần trả lời tất cả câu nghe trước khi nộp.",
        )

    correct_count = 0
    results = []

    for item in items:
        user_answer = submitted.get(
            item.id
        )

        is_correct = (
            user_answer
            == item.correct_answer
        )

        if is_correct:
            correct_count += 1

        results.append(
            {
                "listening_id": item.id,
                "correct": is_correct,
                "correct_answer": item.correct_answer,
                "audio_text": item.audio_text,
                "audio_pinyin": item.audio_pinyin,
                "audio_meaning": item.audio_meaning,
                "explanation_vi": item.explanation_vi,
            }
        )

    score = round(
        (
            correct_count
            / len(items)
        )
        * 100
    )

    saved = db.scalar(
        select(UserListeningResult)
        .where(
            UserListeningResult.user_id
            == current_user.id,
            UserListeningResult.lesson_id
            == lesson_id,
        )
    )

    if not saved:
        saved = UserListeningResult(
            user_id=current_user.id,
            lesson_id=lesson_id,
            latest_score=score,
            best_score=score,
            attempts=1,
        )
        db.add(saved)
    else:
        saved.latest_score = score
        saved.best_score = max(
            saved.best_score,
            score,
        )
        saved.attempts += 1

    # QUAN TRỌNG:
    saved.latest_total = len(items)
    saved.latest_correct = correct_count
    # Listening KHÔNG thay đổi progress_percent
    # và KHÔNG đánh dấu completed.
    # Quiz cuối bài vẫn là phần quyết định hoàn thành bài.
    db.add_all([
        LearningEvent(
            user_id=current_user.id,
            lesson_id=lesson_id,
            listening_id=result["listening_id"],
            kind="listen_submit",
            correct=result["correct"],
        )
        for result in results
    ])
    db.commit()
    db.refresh(saved)

    return {
        "lesson_id": lesson_id,
        "total_questions": len(items),
        "correct_answers": correct_count,
        "score": score,
        "latest_score": saved.latest_score,
        "best_score": saved.best_score,
        "attempts": saved.attempts,
        "results": results,
    }


# =========================================
# BÀI TẬP
# =========================================

@router.get(
    "/lessons/{lesson_id}/exercises",
    response_model=list[ExerciseResponse],
)
def get_lesson_exercises(
    lesson_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    exercises = db.scalars(
        select(Exercise)
        .where(
            Exercise.lesson_id == lesson_id
        )
        .order_by(
            Exercise.order_index
        )
    ).all()

    return exercises
@router.post(
    "/lessons/{lesson_id}/quiz",
    response_model=QuizResultResponse,
)
def submit_lesson_quiz(
    lesson_id: int,
    data: QuizSubmitRequest,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    lesson = _viewable_lesson(db, lesson_id, current_user)

    exercises = db.scalars(
        select(Exercise)
        .where(
            Exercise.lesson_id
            == lesson_id
        )
        .order_by(
            Exercise.order_index
        )
    ).all()

    if not exercises:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bài học chưa có bài kiểm tra",
        )

    submitted_answers = {
        item.exercise_id: item.answer
        for item in data.answers
    }

    # Bắt buộc trả lời đủ tất cả câu.
    if len(submitted_answers) != len(exercises):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bạn cần trả lời tất cả câu hỏi trước khi nộp bài.",
        )

    results = []
    answer_rows = []
    correct_count = 0

    for exercise in exercises:
        user_answer = submitted_answers.get(
            exercise.id
        )

        is_correct = grade_exercise_answer(
            exercise.exercise_type,
            user_answer,
            exercise.correct_answer,
            exercise.options if isinstance(exercise.options, list) else None,
        )

        if is_correct:
            correct_count += 1

        results.append(
            QuizResultItem(
                exercise_id=exercise.id,
                correct=is_correct,
                correct_answer=exercise.correct_answer,
                explanation_vi=exercise.explanation_vi,
            )
        )

        # Lưu snapshot để lịch sử không bị thay đổi
        # nếu giáo viên chỉnh sửa câu hỏi sau này.
        answer_rows.append(
            {
                "exercise": exercise,
                "selected_answer": user_answer,
                "is_correct": is_correct,
            }
        )

    total_questions = len(exercises)

    score = round(
        (
            correct_count
            / total_questions
        )
        * 100
    )

    passed = score >= 80

    # =====================================================
    # LƯU LỊCH SỬ MỖI LẦN LÀM QUIZ
    # =====================================================
    attempt = QuizAttempt(
        user_id=current_user.id,
        lesson_id=lesson_id,
        score=score,
        correct_count=correct_count,
        total_questions=total_questions,
        passed=passed,
    )

    db.add(attempt)
    db.flush()

    for item in answer_rows:
        exercise = item["exercise"]

        db.add(
            QuizAttemptAnswer(
                attempt_id=attempt.id,
                exercise_id=exercise.id,
                exercise_type=(
                    exercise.exercise_type
                    or "multiple_choice"
                ),
                question_snapshot=exercise.question,
                options_snapshot=exercise.options or [],
                selected_answer=item["selected_answer"],
                correct_answer=exercise.correct_answer,
                is_correct=item["is_correct"],
                explanation_vi=exercise.explanation_vi,
            )
        )

    # =====================================================
    # ĐẠT >= 80% MỘT LẦN = HOÀN THÀNH BÀI VĨNH VIỄN
    # =====================================================
    if passed:
        now = datetime.now(timezone.utc)
        completion = pg_insert(UserLessonProgress).values(
            user_id=current_user.id, lesson_id=lesson_id, status="completed",
            progress_percent=100, started_at=now, completed_at=now, updated_at=now,
        )
        db.execute(completion.on_conflict_do_update(
            index_elements=["user_id", "lesson_id"],
            set_={"status": "completed", "progress_percent": 100, "updated_at": now,
                  "started_at": func.coalesce(UserLessonProgress.started_at, now),
                  "completed_at": func.coalesce(UserLessonProgress.completed_at, now)},
        ))
    # Một transaction lưu cả lịch sử Quiz + trạng thái bài.
    db.commit()

    try:
        from app.routers.gamification import award_user_coins
        award_user_coins(db, current_user.id, 60 if passed else 20)
    except Exception:
        pass

    return QuizResultResponse(
        total_questions=total_questions,
        correct_answers=correct_count,
        score=score,
        passed=passed,
        results=results,
    )


# =========================================
# LỊCH SỬ QUIZ CỦA NGƯỜI HỌC
# =========================================

@router.get(
    "/quiz/history",
)
def get_my_quiz_history(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    attempts = db.scalars(
        select(QuizAttempt)
        .where(
            QuizAttempt.user_id
            == current_user.id
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttempt.id.desc(),
        )
    ).all()

    return [
        {
            "id": item.id,
            "lesson_id": item.lesson_id,
            "score": item.score,
            "correct_count": item.correct_count,
            "total_questions": item.total_questions,
            "passed": item.passed,
            "created_at": item.created_at,
        }
        for item in attempts
    ]


@router.get(
    "/lessons/{lesson_id}/quiz/history",
)
def get_lesson_quiz_history(
    lesson_id: int,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    attempts = db.scalars(
        select(QuizAttempt)
        .where(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttempt.lesson_id
            == lesson_id,
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttempt.id.desc(),
        )
    ).all()

    payload = []

    for attempt in attempts:
        answers = db.scalars(
            select(QuizAttemptAnswer)
            .where(
                QuizAttemptAnswer.attempt_id
                == attempt.id
            )
            .order_by(
                QuizAttemptAnswer.id
            )
        ).all()

        payload.append(
            {
                "id": attempt.id,
                "lesson_id": attempt.lesson_id,
                "score": attempt.score,
                "correct_count": attempt.correct_count,
                "total_questions": attempt.total_questions,
                "passed": attempt.passed,
                "created_at": attempt.created_at,
                "wrong_answers": [
                    {
                        "exercise_id": answer.exercise_id,
                        "exercise_type": answer.exercise_type,
                        "question": answer.question_snapshot,
                        "options": answer.options_snapshot,
                        "selected_answer": answer.selected_answer,
                        "correct_answer": answer.correct_answer,
                        "explanation_vi": answer.explanation_vi,
                    }
                    for answer in answers
                    if not answer.is_correct
                ],
            }
        )

    return payload


@router.get(
    "/quiz/wrong-answers",
)
def get_my_wrong_answers(
    limit: int = 50,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    safe_limit = max(
        1,
        min(limit, 200),
    )

    rows = db.execute(
        select(
            QuizAttemptAnswer,
            QuizAttempt,
        )
        .join(
            QuizAttempt,
            QuizAttempt.id
            == QuizAttemptAnswer.attempt_id,
        )
        .where(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttemptAnswer.is_correct
            .is_(False),
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttemptAnswer.id.desc(),
        )
        .limit(safe_limit)
    ).all()

    return [
        {
            "attempt_id": attempt.id,
            "lesson_id": attempt.lesson_id,
            "score": attempt.score,
            "created_at": attempt.created_at,
            "exercise_id": answer.exercise_id,
            "exercise_type": answer.exercise_type,
            "question": answer.question_snapshot,
            "options": answer.options_snapshot,
            "selected_answer": answer.selected_answer,
            "correct_answer": answer.correct_answer,
            "explanation_vi": answer.explanation_vi,
        }
        for answer, attempt in rows
    ]

# =========================================
# NOI DUNG BAI KHOA / HOI THOAI NEW HSK
# =========================================

@router.get(
    "/lessons/{lesson_id}/sections",
    response_model=list[LessonSectionResponse],
)
def get_lesson_sections(
    lesson_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # 1. Tim bai hoc
    lesson = db.get(Lesson, lesson_id)

    if lesson is None:
        raise HTTPException(
            status_code=404,
            detail="Không tìm thấy bài học",
        )

    # 2. Kiem tra khoa hoc
    course = db.get(Course, lesson.course_id)

    if course is None:
        raise HTTPException(
            status_code=404,
            detail="Không tìm thấy khóa học",
        )

    # 3. Teacher/Admin duoc xem truoc bai chua xuat ban
    role = getattr(current_user, "role", None)
    role = getattr(role, "value", role)

    is_staff = str(role or "").strip().lower() in {
        "teacher",
        "admin",
    }

    if not is_staff:
        if not course.is_active or not lesson.is_published:
            raise HTTPException(
                status_code=404,
                detail="Bài học chưa được xuất bản",
            )

    # 4. Lay cac bai khoa kem tung luot hoi thoai
    stmt = (
        select(LessonSection)
        .options(selectinload(LessonSection.lines))
        .where(LessonSection.lesson_id == lesson_id)
        .order_by(
            LessonSection.order_index,
            LessonSection.id,
        )
    )

    sections = db.scalars(stmt).all()

    return sections
