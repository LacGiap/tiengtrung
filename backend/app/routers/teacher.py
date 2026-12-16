from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.auth import get_current_user
from app.core.permissions import require_teacher
from app.db.database import get_db
from app.models.course import Course
from app.models.lesson_content import LessonSection, LessonSectionLine
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.services.hsk1_title_display_v1581 import canonical_teacher_title
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.notification import TeacherAnnouncement
from app.models.quiz_history import QuizAttempt
from app.models.listening import UserListeningResult
from app.models.textbook_draft_import import TextbookDraftImport
from app.models.textbook_extraction_draft import TextbookExtractionDraft
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import UserLessonSectionProgress
from app.models.user import User
from app.models.user_profile import UserProfile
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.vocabulary import Vocabulary
from app.services.exercise_grading import normalize_and_validate_exercise


router = APIRouter(
    prefix="/teacher",
    tags=["Giáo viên"],
)


class LessonCreateRequest(BaseModel):
    course_id: int
    lesson_number: int | None = Field(default=None, ge=1, le=999)
    title: str = Field(min_length=1, max_length=200)
    objective: str | None = Field(default=None, max_length=2000)
    estimated_minutes: int = Field(default=20, ge=5, le=240)


class LessonUpdateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    objective: str | None = Field(default=None, max_length=2000)


class LessonSectionLineUpdate(BaseModel):
    # Important: Chinese text & Pinyin must both remain editable before publishing.
    speaker: str | None = Field(default=None, max_length=100)
    hanzi: str = Field(min_length=1, max_length=3000)
    pinyin: str = Field(min_length=1, max_length=3000)
    meaning_vi: str = Field(min_length=1, max_length=3000)


class LessonSectionCreateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    section_type: str = Field(default="dialogue", pattern=r"^(dialogue|reading)$")
    first_line: LessonSectionLineUpdate | None = None


class VocabularyWriteRequest(BaseModel):
    hanzi: str = Field(min_length=1, max_length=100)
    pinyin: str = Field(min_length=1, max_length=255)
    meaning_vi: str = Field(min_length=1, max_length=500)


class GrammarWriteRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    structure: str | None = Field(default=None, max_length=1000)
    explanation_vi: str = Field(min_length=1, max_length=3000)


class ExerciseWriteRequest(BaseModel):
    exercise_type: str = Field(
        default="multiple_choice",
        min_length=1,
        max_length=50,
    )
    question: str = Field(min_length=1, max_length=3000)
    options: list[str] = Field(min_length=2, max_length=20)
    correct_answer: str = Field(min_length=1, max_length=3000)
    explanation_vi: str | None = Field(
        default=None,
        max_length=3000,
    )


def get_lesson_or_404(
    lesson_id: int,
    db: Session,
) -> Lesson:
    lesson = db.scalar(
        select(Lesson).where(
            Lesson.id == lesson_id
        )
    )

    if not lesson:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bài học.",
        )

    return lesson



def assert_lesson_editable(lesson: Lesson, db: Session) -> None:
    # Teacher can freely edit lessons and toggle publish status without rigid audit locks.
    return None


def validate_exercise_data(
    data: ExerciseWriteRequest,
) -> tuple[str, list[str], str]:
    return normalize_and_validate_exercise(
        data.exercise_type,
        data.question,
        data.options,
        data.correct_answer,
    )


@router.get("/dashboard")
def teacher_dashboard(
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    total_lessons = (
        db.scalar(
            select(func.count(Lesson.id))
        )
        or 0
    )

    return {
        "message": "Truy cập trang giáo viên thành công.",
        "teacher": {
            "id": current_user.id,
            "email": current_user.email,
            "full_name": current_user.full_name,
            "role": current_user.role,
        },
        "stats": {
            "total_lessons": total_lessons,
        },
    }


@router.post("/lessons", status_code=status.HTTP_201_CREATED)
def create_teacher_lesson(
    data: LessonCreateRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    course = db.get(Course, data.course_id)
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy khóa học đã chọn.",
        )

    if data.lesson_number is not None:
        target_number = data.lesson_number
        existing = db.scalar(
            select(Lesson.id).where(
                Lesson.course_id == course.id,
                Lesson.lesson_number == target_number,
            )
        )
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Bài số {target_number} đã tồn tại trong khóa “{course.title}”. Hãy chọn số bài khác hoặc để trống để tự động đánh số tiếp theo.",
            )
    else:
        max_num = (
            db.scalar(
                select(func.max(Lesson.lesson_number)).where(
                    Lesson.course_id == course.id
                )
            )
            or 0
        )
        target_number = max_num + 1

    lesson = Lesson(
        course_id=course.id,
        lesson_number=target_number,
        title=data.title.strip(),
        objective=data.objective.strip() if data.objective and data.objective.strip() else None,
        estimated_minutes=data.estimated_minutes,
        is_published=False,
    )
    db.add(lesson)
    try:
        db.commit()
        db.refresh(lesson)
    except IntegrityError as err:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Số thứ tự bài học bị trùng trong khóa học này.",
        ) from err

    return {
        "message": f"Đã tạo Bài {lesson.lesson_number}: {lesson.title} (bản nháp).",
        "lesson": {
            "id": lesson.id,
            "course_id": lesson.course_id,
            "lesson_number": lesson.lesson_number,
            "title": lesson.title,
            "objective": lesson.objective,
            "course_code": course.code,
            "course_title": course.title,
            "is_published": bool(lesson.is_published),
        },
    }


@router.get("/lessons")
def get_teacher_lessons(
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lessons = db.scalars(
        select(Lesson).options(selectinload(Lesson.course))
        .order_by(Lesson.course_id.asc(), Lesson.lesson_number.asc())
    ).all()

    return [
        {
            "id": lesson.id,
            "course_id": lesson.course_id,
            "lesson_number": lesson.lesson_number,
            "title": canonical_teacher_title(lesson),
            "legacy_title": lesson.title,
            "objective": lesson.objective,
            "course_code": lesson.course.code if lesson.course else "",
            "course_title": lesson.course.title if lesson.course else "Khác",
            "is_published": bool(lesson.is_published),
        }
        for lesson in lessons
    ]


@router.get("/lessons/{lesson_id}")
def get_teacher_lesson_detail(
    lesson_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = get_lesson_or_404(
        lesson_id,
        db,
    )

    vocabularies = db.scalars(
        select(Vocabulary)
        .where(
            Vocabulary.lesson_id == lesson_id
        )
        .order_by(
            Vocabulary.order_index.asc()
        )
    ).all()

    grammar_points = db.scalars(
        select(GrammarPoint)
        .where(
            GrammarPoint.lesson_id == lesson_id
        )
        .order_by(
            GrammarPoint.order_index.asc()
        )
    ).all()

    exercises = db.scalars(
        select(Exercise)
        .where(
            Exercise.lesson_id == lesson_id
        )
        .order_by(
            Exercise.order_index.asc()
        )
    ).all()

    sections = db.scalars(
        select(LessonSection).options(selectinload(LessonSection.lines))
        .where(LessonSection.lesson_id == lesson_id)
        .order_by(LessonSection.order_index.asc())
    ).all()

    return {
        "lesson_sections": [
            {
                "id": section.id,
                "title": section.title,
                "section_type": section.section_type,
                "source_type": section.source_type,
                "image_url": section.image_url,
                "lines": [
                    {"id": line.id, "speaker": line.speaker, "hanzi": line.hanzi,
                     "pinyin": line.pinyin, "meaning_vi": line.meaning_vi}
                    for line in section.lines
                ],
            }
            for section in sections
        ],
        "lesson": {
            "id": lesson.id,
            "course_id": lesson.course_id,
            "lesson_number": lesson.lesson_number,
            "title": lesson.title,
            "objective": lesson.objective,
            "is_published": bool(lesson.is_published),
        },
        "vocabularies": [
            {
                "id": word.id,
                "hanzi": word.hanzi,
                "pinyin": word.pinyin,
                "meaning_vi": word.meaning_vi,
                "order_index": word.order_index,
            }
            for word in vocabularies
        ],
        "grammar_points": [
            {
                "id": item.id,
                "title": item.title,
                "structure": item.structure,
                "explanation_vi": item.explanation_vi,
                "order_index": item.order_index,
            }
            for item in grammar_points
        ],
        "exercises": [
            {
                "id": item.id,
                "exercise_type": item.exercise_type,
                "question": item.question,
                "options": item.options,
                "correct_answer": item.correct_answer,
                "explanation_vi": item.explanation_vi,
                "order_index": item.order_index,
            }
            for item in exercises
        ],
    }


@router.put("/lessons/{lesson_id}")
def update_teacher_lesson(
    lesson_id: int,
    data: LessonUpdateRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = get_lesson_or_404(
        lesson_id,
        db,
    )

    assert_lesson_editable(lesson, db)

    lesson.title = data.title.strip()
    lesson.objective = (
        data.objective.strip()
        if data.objective
        else None
    )

    db.commit()
    db.refresh(lesson)

    return {
        "message": "Cập nhật bài học thành công.",
        "lesson": {
            "id": lesson.id,
            "course_id": lesson.course_id,
            "lesson_number": lesson.lesson_number,
            "title": lesson.title,
            "objective": lesson.objective,
        },
    }


@router.post("/lessons/{lesson_id}/sections", status_code=status.HTTP_201_CREATED)
def create_teacher_lesson_section(
    lesson_id: int,
    data: LessonSectionCreateRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = get_lesson_or_404(lesson_id, db)
    assert_lesson_editable(lesson, db)

    if data.first_line and data.first_line.pinyin.strip() and any('\u3400' <= ch <= '\u9fff' for ch in data.first_line.pinyin):
        raise HTTPException(422, "Pinyin không được chứa chữ Hán.")

    max_order = (
        db.scalar(
            select(func.max(LessonSection.order_index)).where(
                LessonSection.lesson_id == lesson_id
            )
        )
        or 0
    )
    next_order = max_order + 1
    existing_keys = set(
        db.scalars(
            select(LessonSection.section_key).where(LessonSection.lesson_id == lesson_id)
        ).all()
    )
    key_idx = next_order
    section_key = f"{data.section_type}_{key_idx}"
    while section_key in existing_keys:
        key_idx += 1
        section_key = f"{data.section_type}_{key_idx}"

    default_title = "Hội thoại" if data.section_type == "dialogue" else "Bài đọc"
    section = LessonSection(
        lesson_id=lesson_id,
        section_key=section_key,
        section_type=data.section_type,
        title=data.title.strip() if data.title and data.title.strip() else f"{default_title} {next_order}",
        order_index=next_order,
        source_type="editorial",
    )
    if data.first_line:
        section.lines = [
            LessonSectionLine(
                speaker=data.first_line.speaker.strip() if data.first_line.speaker and data.first_line.speaker.strip() else None,
                hanzi=data.first_line.hanzi.strip(),
                pinyin=data.first_line.pinyin.strip(),
                meaning_vi=data.first_line.meaning_vi.strip(),
                order_index=1,
            )
        ]

    db.add(section)
    db.commit()
    db.refresh(section)

    return {
        "message": "Đã thêm phần bài khóa mới.",
        "section": {
            "id": section.id,
            "title": section.title,
            "section_type": section.section_type,
            "source_type": section.source_type,
            "image_url": section.image_url,
            "lines": [
                {
                    "id": line.id,
                    "speaker": line.speaker,
                    "hanzi": line.hanzi,
                    "pinyin": line.pinyin,
                    "meaning_vi": line.meaning_vi,
                }
                for line in section.lines
            ],
        },
    }


@router.delete("/lesson-sections/{section_id}")
def delete_teacher_lesson_section(
    section_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    section = db.get(LessonSection, section_id)
    if section is None:
        raise HTTPException(404, "Không tìm thấy phần bài khóa.")
    assert_lesson_editable(get_lesson_or_404(section.lesson_id, db), db)
    db.delete(section)
    db.commit()
    return {"message": "Đã xóa phần bài khóa.", "id": section_id}


@router.post("/lesson-sections/{section_id}/lines", status_code=status.HTTP_201_CREATED)
def create_teacher_section_line(
    section_id: int,
    data: LessonSectionLineUpdate,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    section = db.get(LessonSection, section_id)
    if section is None:
        raise HTTPException(404, "Không tìm thấy phần bài khóa.")
    assert_lesson_editable(get_lesson_or_404(section.lesson_id, db), db)
    if data.pinyin.strip() and any('\u3400' <= ch <= '\u9fff' for ch in data.pinyin):
        raise HTTPException(422, "Pinyin không được chứa chữ Hán.")

    max_order = (
        db.scalar(
            select(func.max(LessonSectionLine.order_index)).where(
                LessonSectionLine.section_id == section_id
            )
        )
        or 0
    )
    line = LessonSectionLine(
        section_id=section_id,
        speaker=data.speaker.strip() if data.speaker and data.speaker.strip() else None,
        hanzi=data.hanzi.strip(),
        pinyin=data.pinyin.strip(),
        meaning_vi=data.meaning_vi.strip(),
        order_index=max_order + 1,
    )
    db.add(line)
    db.commit()
    db.refresh(line)
    return {
        "message": "Đã thêm câu mới vào bài khóa.",
        "line": {
            "id": line.id,
            "speaker": line.speaker,
            "hanzi": line.hanzi,
            "pinyin": line.pinyin,
            "meaning_vi": line.meaning_vi,
        },
    }


@router.delete("/lesson-section-lines/{line_id}")
def delete_teacher_section_line(
    line_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    line = db.get(LessonSectionLine, line_id)
    if line is None:
        raise HTTPException(404, "Không tìm thấy dòng bài khóa.")
    section = db.get(LessonSection, line.section_id)
    if section is None:
        raise HTTPException(404, "Không tìm thấy phần bài học.")
    assert_lesson_editable(get_lesson_or_404(section.lesson_id, db), db)
    db.delete(line)
    db.commit()
    return {"message": "Đã xóa câu khỏi bài khóa.", "id": line_id}


@router.put("/lesson-section-lines/{line_id}")
def update_teacher_section_line(
    line_id: int,
    data: LessonSectionLineUpdate,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    line = db.get(LessonSectionLine, line_id)
    if line is None:
        raise HTTPException(404, "Không tìm thấy dòng bài khóa.")
    section = db.get(LessonSection, line.section_id)
    if section is None:
        raise HTTPException(404, "Không tìm thấy phần bài học.")
    assert_lesson_editable(get_lesson_or_404(section.lesson_id, db), db)
    if data.pinyin.strip() and any('\u3400' <= ch <= '\u9fff' for ch in data.pinyin):
        raise HTTPException(422, "Pinyin không được chứa chữ Hán.")
    line.speaker = data.speaker.strip() if data.speaker and data.speaker.strip() else None
    line.hanzi = data.hanzi.strip()
    line.pinyin = data.pinyin.strip()
    line.meaning_vi = data.meaning_vi.strip()
    db.commit()
    return {"message": "Đã cập nhật dòng bài khóa.", "line": {
        "id": line.id, "speaker": line.speaker, "hanzi": line.hanzi,
        "pinyin": line.pinyin, "meaning_vi": line.meaning_vi,
    }}


@router.delete("/lessons/{lesson_id}")
def delete_teacher_lesson(
    lesson_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """Require V7 preview + ID confirmation + archived deletion.

    The legacy direct DELETE can bypass provenance archiving and is no longer
    used by Teacher Center. Keep the route to fail safely for older clients.
    """
    raise HTTPException(
        status_code=409,
        detail="Vui lòng dùng Kiểm tra & xóa ở trang Giáo viên để xem dữ liệu liên quan và xác nhận xóa an toàn.",
    )


@router.post("/lessons/{lesson_id}/vocabularies")
def create_teacher_vocabulary(
    lesson_id: int,
    data: VocabularyWriteRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    assert_lesson_editable(get_lesson_or_404(lesson_id, db), db)

    max_order = (
        db.scalar(
            select(
                func.max(
                    Vocabulary.order_index
                )
            ).where(
                Vocabulary.lesson_id == lesson_id
            )
        )
        or 0
    )

    vocabulary = Vocabulary(
        lesson_id=lesson_id,
        hanzi=data.hanzi.strip(),
        pinyin=data.pinyin.strip(),
        meaning_vi=data.meaning_vi.strip(),
        order_index=max_order + 1,
    )

    db.add(vocabulary)
    db.commit()
    db.refresh(vocabulary)

    return {
        "message": "Thêm từ vựng thành công.",
        "vocabulary": {
            "id": vocabulary.id,
            "hanzi": vocabulary.hanzi,
            "pinyin": vocabulary.pinyin,
            "meaning_vi": vocabulary.meaning_vi,
            "order_index": vocabulary.order_index,
        },
    }


@router.put("/vocabularies/{vocabulary_id}")
def update_teacher_vocabulary(
    vocabulary_id: int,
    data: VocabularyWriteRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    vocabulary = db.scalar(
        select(Vocabulary).where(
            Vocabulary.id == vocabulary_id
        )
    )

    if not vocabulary:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy từ vựng.",
        )

    assert_lesson_editable(get_lesson_or_404(vocabulary.lesson_id, db), db)

    vocabulary.hanzi = data.hanzi.strip()
    vocabulary.pinyin = data.pinyin.strip()
    vocabulary.meaning_vi = data.meaning_vi.strip()

    db.commit()
    db.refresh(vocabulary)

    return {
        "message": "Cập nhật từ vựng thành công.",
        "vocabulary": {
            "id": vocabulary.id,
            "hanzi": vocabulary.hanzi,
            "pinyin": vocabulary.pinyin,
            "meaning_vi": vocabulary.meaning_vi,
            "order_index": vocabulary.order_index,
        },
    }


@router.delete("/vocabularies/{vocabulary_id}")
def delete_teacher_vocabulary(
    vocabulary_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    vocabulary = db.scalar(
        select(Vocabulary).where(
            Vocabulary.id == vocabulary_id
        )
    )

    if not vocabulary:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy từ vựng.",
        )

    assert_lesson_editable(get_lesson_or_404(vocabulary.lesson_id, db), db)

    db.execute(
        delete(UserVocabularyReview).where(
            UserVocabularyReview.vocabulary_id
            == vocabulary_id
        )
    )

    db.delete(vocabulary)
    db.commit()

    return {
        "message": "Xóa từ vựng thành công.",
        "id": vocabulary_id,
    }


@router.post("/lessons/{lesson_id}/grammar-points")
def create_teacher_grammar(
    lesson_id: int,
    data: GrammarWriteRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    assert_lesson_editable(get_lesson_or_404(lesson_id, db), db)

    max_order = (
        db.scalar(
            select(
                func.max(
                    GrammarPoint.order_index
                )
            ).where(
                GrammarPoint.lesson_id == lesson_id
            )
        )
        or 0
    )

    grammar = GrammarPoint(
        lesson_id=lesson_id,
        title=data.title.strip(),
        structure=(
            data.structure.strip()
            if data.structure
            else None
        ),
        explanation_vi=(
            data.explanation_vi.strip()
        ),
        order_index=max_order + 1,
    )

    db.add(grammar)
    db.commit()
    db.refresh(grammar)

    return {
        "message": "Thêm ngữ pháp thành công.",
        "grammar_point": {
            "id": grammar.id,
            "title": grammar.title,
            "structure": grammar.structure,
            "explanation_vi": grammar.explanation_vi,
            "order_index": grammar.order_index,
        },
    }


@router.put("/grammar-points/{grammar_id}")
def update_teacher_grammar(
    grammar_id: int,
    data: GrammarWriteRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    grammar = db.scalar(
        select(GrammarPoint).where(
            GrammarPoint.id == grammar_id
        )
    )

    if not grammar:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy điểm ngữ pháp.",
        )

    assert_lesson_editable(get_lesson_or_404(grammar.lesson_id, db), db)

    grammar.title = data.title.strip()
    grammar.structure = (
        data.structure.strip()
        if data.structure
        else None
    )
    grammar.explanation_vi = (
        data.explanation_vi.strip()
    )

    db.commit()
    db.refresh(grammar)

    return {
        "message": "Cập nhật ngữ pháp thành công.",
        "grammar_point": {
            "id": grammar.id,
            "title": grammar.title,
            "structure": grammar.structure,
            "explanation_vi": grammar.explanation_vi,
            "order_index": grammar.order_index,
        },
    }


@router.delete("/grammar-points/{grammar_id}")
def delete_teacher_grammar(
    grammar_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    grammar = db.scalar(
        select(GrammarPoint).where(
            GrammarPoint.id == grammar_id
        )
    )

    if not grammar:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy điểm ngữ pháp.",
        )

    assert_lesson_editable(get_lesson_or_404(grammar.lesson_id, db), db)

    db.delete(grammar)
    db.commit()

    return {
        "message": "Xóa ngữ pháp thành công.",
        "id": grammar_id,
    }


@router.post("/lessons/{lesson_id}/exercises")
def create_teacher_exercise(
    lesson_id: int,
    data: ExerciseWriteRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    assert_lesson_editable(get_lesson_or_404(lesson_id, db), db)

    exercise_type, options, correct_answer = validate_exercise_data(
        data,
    )

    max_order = (
        db.scalar(
            select(
                func.max(
                    Exercise.order_index
                )
            ).where(
                Exercise.lesson_id == lesson_id
            )
        )
        or 0
    )

    exercise = Exercise(
        lesson_id=lesson_id,
        exercise_type=exercise_type,
        question=data.question.strip(),
        options=options,
        correct_answer=correct_answer,
        explanation_vi=(
            data.explanation_vi.strip()
            if data.explanation_vi
            else None
        ),
        order_index=max_order + 1,
    )

    db.add(exercise)
    db.commit()
    db.refresh(exercise)

    return {
        "message": "Thêm câu hỏi thành công.",
        "exercise": {
            "id": exercise.id,
            "exercise_type": exercise.exercise_type,
            "question": exercise.question,
            "options": exercise.options,
            "correct_answer": exercise.correct_answer,
            "explanation_vi": exercise.explanation_vi,
            "order_index": exercise.order_index,
        },
    }


@router.put("/exercises/{exercise_id}")
def update_teacher_exercise(
    exercise_id: int,
    data: ExerciseWriteRequest,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    exercise = db.scalar(
        select(Exercise).where(
            Exercise.id == exercise_id
        )
    )

    if not exercise:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy câu hỏi.",
        )

    assert_lesson_editable(get_lesson_or_404(exercise.lesson_id, db), db)

    exercise_type, options, correct_answer = validate_exercise_data(
        data,
    )

    exercise.exercise_type = exercise_type
    exercise.question = data.question.strip()
    exercise.options = options
    exercise.correct_answer = correct_answer
    exercise.explanation_vi = (
        data.explanation_vi.strip()
        if data.explanation_vi
        else None
    )

    db.commit()
    db.refresh(exercise)

    return {
        "message": "Cập nhật câu hỏi thành công.",
        "exercise": {
            "id": exercise.id,
            "exercise_type": exercise.exercise_type,
            "question": exercise.question,
            "options": exercise.options,
            "correct_answer": exercise.correct_answer,
            "explanation_vi": exercise.explanation_vi,
            "order_index": exercise.order_index,
        },
    }


@router.delete("/exercises/{exercise_id}")
def delete_teacher_exercise(
    exercise_id: int,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    exercise = db.scalar(
        select(Exercise).where(
            Exercise.id == exercise_id
        )
    )

    if not exercise:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy câu hỏi.",
        )

    assert_lesson_editable(get_lesson_or_404(exercise.lesson_id, db), db)

    db.delete(exercise)
    db.commit()

    return {
        "message": "Xóa câu hỏi thành công.",
        "id": exercise_id,
    }


class TogglePublishRequest(BaseModel):
    is_published: bool | None = None


@router.post("/lessons/{lesson_id}/toggle-publish")
def toggle_teacher_lesson_publish(
    lesson_id: int,
    data: TogglePublishRequest | None = None,
    current_user: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    lesson = get_lesson_or_404(lesson_id, db)
    was_published = bool(lesson.is_published)
    if data is not None and data.is_published is not None:
        lesson.is_published = bool(data.is_published)
    else:
        lesson.is_published = not bool(lesson.is_published)

    course = db.get(Course, lesson.course_id)
    if course and lesson.is_published and not course.is_active:
        course.is_active = True

    # Automatically broadcast a new-lesson notification to all students when newly published
    if lesson.is_published and not was_published:
        target_url = f"/learn/{lesson.id}"
        already_announced = db.scalar(
            select(TeacherAnnouncement.id).where(TeacherAnnouncement.action_url == target_url).limit(1)
        )
        if not already_announced:
            course_label = f"{course.level} · " if course else ""
            author_name = (current_user.full_name or "").strip() or "Giảng viên"
            db.add(
                TeacherAnnouncement(
                    author_id=current_user.id,
                    author_name=author_name,
                    title=f"📘 Bài học mới xuất bản: {course_label}Bài {lesson.lesson_number} — {lesson.title}",
                    message=lesson.objective
                    or f"Giảng viên vừa xuất bản Bài {lesson.lesson_number} ({lesson.title}). Nhấn vào để bắt đầu học ngay!",
                    action_url=target_url,
                    action_label=f"Học Bài {lesson.lesson_number} →",
                )
            )

    db.commit()
    db.refresh(lesson)

    return {
        "message": (
            f"Đã xuất bản Bài {lesson.lesson_number}: {lesson.title}."
            if lesson.is_published
            else f"Đã chuyển Bài {lesson.lesson_number}: {lesson.title} về bản nháp."
        ),
        "lesson_id": lesson.id,
        "is_published": bool(lesson.is_published),
    }


@router.get("/student-analytics")
def get_teacher_student_analytics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    users = db.scalars(
        select(User)
        .options(selectinload(User.profile))
        .order_by(User.created_at.desc())
    ).all()

    lessons_list = db.scalars(
        select(Lesson)
        .options(selectinload(Lesson.course))
        .order_by(Lesson.course_id.asc(), Lesson.lesson_number.asc())
    ).all()
    lesson_map = {item.id: item for item in lessons_list}

    all_progress = db.scalars(
        select(UserLessonProgress).order_by(UserLessonProgress.updated_at.desc())
    ).all()
    all_quizzes = db.scalars(
        select(QuizAttempt).order_by(QuizAttempt.created_at.desc())
    ).all()
    all_vocab_reviews = db.scalars(
        select(UserVocabularyReview)
    ).all()

    progress_by_user: dict[int, list[UserLessonProgress]] = {}
    progress_by_lesson: dict[int, list[UserLessonProgress]] = {}
    for p in all_progress:
        progress_by_user.setdefault(p.user_id, []).append(p)
        progress_by_lesson.setdefault(p.lesson_id, []).append(p)

    quizzes_by_user: dict[int, list[QuizAttempt]] = {}
    quizzes_by_lesson: dict[int, list[QuizAttempt]] = {}
    for q in all_quizzes:
        quizzes_by_user.setdefault(q.user_id, []).append(q)
        quizzes_by_lesson.setdefault(q.lesson_id, []).append(q)

    vocab_by_user: dict[int, list[UserVocabularyReview]] = {}
    for v in all_vocab_reviews:
        vocab_by_user.setdefault(v.user_id, []).append(v)

    student_rows = []
    active_learners_count = 0

    for u in users:
        u_prog = progress_by_user.get(u.id, [])
        u_quiz = quizzes_by_user.get(u.id, [])
        u_vocab = vocab_by_user.get(u.id, [])

        # Include all student accounts plus any teacher/test account that has learning records
        if u.role != "student" and not (u_prog or u_quiz or u_vocab):
            continue

        completed_lessons = [
            p for p in u_prog if p.status == "completed" or (p.progress_percent or 0) >= 100
        ]
        in_progress_lessons = [
            p for p in u_prog
            if p not in completed_lessons and ((p.progress_percent or 0) > 0 or p.status == "in_progress")
        ]

        avg_quiz_score = (
            round(sum(q.score for q in u_quiz) / len(u_quiz), 1)
            if u_quiz
            else 0.0
        )
        passed_quizzes = sum(1 for q in u_quiz if q.passed)

        mastered_words = sum(
            1 for v in u_vocab if (v.correct_streak or 0) >= 3 or v.status == "mastered"
        )
        learning_words = len(u_vocab) - mastered_words

        latest_prog = u_prog[0] if u_prog else None
        latest_lesson_obj = lesson_map.get(latest_prog.lesson_id) if latest_prog else None

        last_active_dt = None
        for p in u_prog:
            if p.updated_at and (last_active_dt is None or p.updated_at > last_active_dt):
                last_active_dt = p.updated_at
        for q in u_quiz:
            if q.created_at and (last_active_dt is None or q.created_at > last_active_dt):
                last_active_dt = q.created_at

        if u_prog or u_quiz or u_vocab:
            active_learners_count += 1

        recent_lessons_detail = []
        for p in u_prog[:6]:
            l_obj = lesson_map.get(p.lesson_id)
            if not l_obj:
                continue
            recent_lessons_detail.append({
                "lesson_id": l_obj.id,
                "lesson_number": l_obj.lesson_number,
                "lesson_title": canonical_teacher_title(l_obj),
                "course_title": l_obj.course.title if l_obj.course else "Khóa học",
                "status": p.status,
                "progress_percent": p.progress_percent or 0,
                "stage_label": p.stage_label or ("Đã hoàn thành" if (p.progress_percent or 0) >= 100 else "Đang học"),
                "updated_at": p.updated_at.isoformat() if p.updated_at else None,
            })

        recent_quizzes_detail = []
        for q in u_quiz[:6]:
            l_obj = lesson_map.get(q.lesson_id)
            recent_quizzes_detail.append({
                "quiz_id": q.id,
                "lesson_id": q.lesson_id,
                "lesson_number": l_obj.lesson_number if l_obj else 0,
                "lesson_title": canonical_teacher_title(l_obj) if l_obj else f"Bài #{q.lesson_id}",
                "score": q.score,
                "correct_count": q.correct_count,
                "total_questions": q.total_questions,
                "passed": bool(q.passed),
                "created_at": q.created_at.isoformat() if q.created_at else None,
            })

        profile = u.profile
        student_rows.append({
            "user_id": u.id,
            "full_name": u.full_name or u.email.split("@")[0],
            "email": u.email,
            "role": u.role,
            "current_level": profile.current_level if profile else "HSK 1",
            "target_level": profile.target_level if profile else "HSK 2",
            "daily_minutes": profile.daily_minutes if profile and profile.daily_minutes else 20,
            "learning_goal": profile.learning_goal if profile else None,
            "completed_lessons_count": len(completed_lessons),
            "in_progress_lessons_count": len(in_progress_lessons),
            "total_touched_lessons": len(u_prog),
            "quiz_attempts_count": len(u_quiz),
            "quiz_passed_count": passed_quizzes,
            "avg_quiz_score": avg_quiz_score,
            "vocab_total_reviewed": len(u_vocab),
            "vocab_mastered_count": mastered_words,
            "vocab_learning_count": learning_words,
            "current_lesson_title": (
                f"Bài {latest_lesson_obj.lesson_number}: {canonical_teacher_title(latest_lesson_obj)}"
                if latest_lesson_obj
                else "Chưa bắt đầu bài học"
            ),
            "current_lesson_progress": latest_prog.progress_percent if latest_prog else 0,
            "last_active_at": last_active_dt.isoformat() if last_active_dt else (u.created_at.isoformat() if u.created_at else None),
            "recent_lessons": recent_lessons_detail,
            "recent_quizzes": recent_quizzes_detail,
        })

    # Sort students so active learners appear first
    student_rows.sort(
        key=lambda item: (
            item["completed_lessons_count"] + item["in_progress_lessons_count"] + item["quiz_attempts_count"] > 0,
            item["completed_lessons_count"],
            item["vocab_total_reviewed"],
            item["avg_quiz_score"],
        ),
        reverse=True,
    )

    lesson_breakdown = []
    for l_obj in lessons_list:
        l_prog = progress_by_lesson.get(l_obj.id, [])
        l_quiz = quizzes_by_lesson.get(l_obj.id, [])
        if not l_prog and not l_quiz and not l_obj.is_published:
            continue
        completed_c = sum(1 for p in l_prog if p.status == "completed" or (p.progress_percent or 0) >= 100)
        studying_c = sum(1 for p in l_prog if p.status != "completed" and 0 < (p.progress_percent or 0) < 100)
        avg_progress = (
            round(sum((p.progress_percent or 0) for p in l_prog) / len(l_prog), 1)
            if l_prog
            else 0.0
        )
        avg_score = (
            round(sum(q.score for q in l_quiz) / len(l_quiz), 1)
            if l_quiz
            else 0.0
        )
        lesson_breakdown.append({
            "lesson_id": l_obj.id,
            "lesson_number": l_obj.lesson_number,
            "title": canonical_teacher_title(l_obj),
            "course_title": l_obj.course.title if l_obj.course else "Khóa học",
            "course_code": l_obj.course.code if l_obj.course else "",
            "is_published": bool(l_obj.is_published),
            "learners_count": len(l_prog),
            "completed_count": completed_c,
            "studying_count": studying_c,
            "avg_progress_percent": avg_progress,
            "quiz_attempts_count": len(l_quiz),
            "avg_quiz_score": avg_score,
        })

    lesson_breakdown.sort(
        key=lambda x: (x["learners_count"], x["quiz_attempts_count"], x["completed_count"]),
        reverse=True,
    )

    total_completed_lessons = sum(
        1 for p in all_progress if p.status == "completed" or (p.progress_percent or 0) >= 100
    )
    overall_avg_quiz_score = (
        round(sum(q.score for q in all_quizzes) / len(all_quizzes), 1)
        if all_quizzes
        else 0.0
    )

    return {
        "overview": {
            "total_students": len(student_rows),
            "active_learners": active_learners_count,
            "total_lesson_completions": total_completed_lessons,
            "total_lessons_in_progress": sum(
                1 for p in all_progress if p.status != "completed" and 0 < (p.progress_percent or 0) < 100
            ),
            "total_quiz_attempts": len(all_quizzes),
            "overall_avg_quiz_score": overall_avg_quiz_score,
            "total_vocab_reviewed": len(all_vocab_reviews),
            "total_vocab_mastered": sum(
                1 for v in all_vocab_reviews if (v.correct_streak or 0) >= 3 or v.status == "mastered"
            ),
        },
        "students": student_rows,
        "lessons": lesson_breakdown[:30],
    }
