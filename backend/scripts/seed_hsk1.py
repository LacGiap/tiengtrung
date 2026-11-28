import json
from pathlib import Path

from sqlalchemy import delete, select

from app.db.database import SessionLocal
from app.models.course import Course
from app.models.exercise import Exercise
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.vocabulary import Vocabulary


DATA_FILE = (
    Path(__file__).resolve().parents[1]
    / "data"
    / "hsk1_lessons.json"
)


def seed_hsk1():
    db = SessionLocal()

    try:
        # =========================================
        # ĐỌC FILE JSON
        # =========================================

        with open(
            DATA_FILE,
            "r",
            encoding="utf-8",
        ) as file:
            data = json.load(file)


        course_data = data["course"]
        lessons_data = data["lessons"]


        # =========================================
        # COURSE
        # =========================================

        course = db.scalar(
            select(Course).where(
                Course.code
                == course_data["code"]
            )
        )


        if not course:
            course = Course(
                code=course_data["code"],
                title=course_data["title"],
                description=course_data.get(
                    "description"
                ),
                level=course_data["level"],
                total_lessons=20,
                is_active=True,
            )

            db.add(course)

            db.flush()

        else:
            course.title = (
                course_data["title"]
            )

            course.description = (
                course_data.get(
                    "description"
                )
            )

            course.level = (
                course_data["level"]
            )

            course.total_lessons = 20

            course.is_active = True


        # =========================================
        # LESSONS
        # =========================================

        for lesson_data in lessons_data:

            lesson_number = (
                lesson_data[
                    "lesson_number"
                ]
            )


            lesson = db.scalar(
                select(Lesson).where(
                    Lesson.course_id
                    == course.id,

                    Lesson.lesson_number
                    == lesson_number,
                )
            )


            # Nếu chưa có bài thì tạo mới
            if not lesson:
                lesson = Lesson(
                    course_id=course.id,
                    lesson_number=lesson_number,
                    title=lesson_data[
                        "title"
                    ],
                    objective=lesson_data.get(
                        "objective"
                    ),
                    estimated_minutes=(
                        lesson_data.get(
                            "estimated_minutes",
                            30,
                        )
                    ),
                    is_published=(
                        lesson_data.get(
                            "is_published",
                            True,
                        )
                    ),
                )

                db.add(lesson)
                db.flush()

            # Nếu đã có thì cập nhật
            else:
                lesson.title = (
                    lesson_data["title"]
                )

                lesson.objective = (
                    lesson_data.get(
                        "objective"
                    )
                )

                lesson.estimated_minutes = (
                    lesson_data.get(
                        "estimated_minutes",
                        30,
                    )
                )

                lesson.is_published = (
                    lesson_data.get(
                        "is_published",
                        True,
                    )
                )


            # =====================================
            # XÓA CONTENT CŨ
            # nhưng KHÔNG xóa Lesson
            # => giữ nguyên lesson.id và progress
            # =====================================

            db.execute(
                delete(Vocabulary).where(
                    Vocabulary.lesson_id
                    == lesson.id
                )
            )

            db.execute(
                delete(GrammarPoint).where(
                    GrammarPoint.lesson_id
                    == lesson.id
                )
            )

            db.execute(
                delete(Exercise).where(
                    Exercise.lesson_id
                    == lesson.id
                )
            )


            # =====================================
            # VOCABULARY
            # =====================================

            vocabularies = (
                lesson_data.get(
                    "vocabularies",
                    [],
                )
            )


            for index, word in enumerate(
                vocabularies,
                start=1,
            ):
                db.add(
                    Vocabulary(
                        lesson_id=lesson.id,
                        hanzi=word[
                            "hanzi"
                        ],
                        pinyin=word[
                            "pinyin"
                        ],
                        meaning_vi=word[
                            "meaning_vi"
                        ],
                        word_type=word.get(
                            "word_type"
                        ),
                        example_hanzi=(
                            word.get(
                                "example_hanzi"
                            )
                        ),
                        example_pinyin=(
                            word.get(
                                "example_pinyin"
                            )
                        ),
                        example_meaning_vi=(
                            word.get(
                                "example_meaning_vi"
                            )
                        ),
                        order_index=index,
                    )
                )


            # =====================================
            # GRAMMAR
            # =====================================

            grammar_points = (
                lesson_data.get(
                    "grammar_points",
                    [],
                )
            )


            for index, grammar in enumerate(
                grammar_points,
                start=1,
            ):
                db.add(
                    GrammarPoint(
                        lesson_id=lesson.id,
                        title=grammar[
                            "title"
                        ],
                        structure=grammar.get(
                            "structure"
                        ),
                        explanation_vi=(
                            grammar[
                                "explanation_vi"
                            ]
                        ),
                        example_hanzi=(
                            grammar.get(
                                "example_hanzi"
                            )
                        ),
                        example_pinyin=(
                            grammar.get(
                                "example_pinyin"
                            )
                        ),
                        example_meaning_vi=(
                            grammar.get(
                                "example_meaning_vi"
                            )
                        ),
                        order_index=index,
                    )
                )


            # =====================================
            # EXERCISES
            # =====================================

            exercises = (
                lesson_data.get(
                    "exercises",
                    [],
                )
            )


            for index, exercise in enumerate(
                exercises,
                start=1,
            ):
                db.add(
                    Exercise(
                        lesson_id=lesson.id,
                        exercise_type=(
                            exercise.get(
                                "exercise_type",
                                "multiple_choice",
                            )
                        ),
                        question=exercise[
                            "question"
                        ],
                        options=exercise[
                            "options"
                        ],
                        correct_answer=(
                            exercise[
                                "correct_answer"
                            ]
                        ),
                        explanation_vi=(
                            exercise.get(
                                "explanation_vi"
                            )
                        ),
                        order_index=index,
                    )
                )


            print(
                f"✓ Bài {lesson_number}: "
                f"{lesson.title}"
            )


        # =========================================
        # COMMIT
        # =========================================

        db.commit()

        print()
        print(
            "================================="
        )
        print(
            "Đã cập nhật dữ liệu HSK1 thành công."
        )
        print(
            f"Tổng số bài trong file: "
            f"{len(lessons_data)}"
        )
        print(
            "================================="
        )


    except Exception as error:
        db.rollback()

        print(
            "Có lỗi khi nhập dữ liệu:"
        )

        print(error)

        raise


    finally:
        db.close()


if __name__ == "__main__":
    seed_hsk1()