from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.grammar_point import GrammarPoint
from app.models.vocabulary import Vocabulary

def seed():
    db = SessionLocal()

    try:
        existing_course = db.scalar(
            select(Course).where(
                Course.code == "HSK1"
            )
        )

        if existing_course:
            print(
                "HSK1 đã tồn tại, không tạo lại."
            )
            return

        course = Course(
            code="HSK1",
            title="Tiếng Trung HSK 1",
            description=(
                "Khóa học tiếng Trung cơ bản "
                "dành cho người mới bắt đầu."
            ),
            level="HSK1",
            total_lessons=20,
            is_active=True,
        )

        db.add(course)
        db.flush()

        lessons = [
            Lesson(
                course_id=course.id,
                lesson_number=1,
                title="你好！Xin chào!",
                objective=(
                    "Học cách chào hỏi và "
                    "giao tiếp cơ bản."
                ),
                estimated_minutes=30,
                is_published=True,
            ),
            Lesson(
                course_id=course.id,
                lesson_number=2,
                title="你叫什么名字？Bạn tên là gì?",
                objective=(
                    "Biết hỏi và giới thiệu "
                    "tên của bản thân."
                ),
                estimated_minutes=30,
                is_published=True,
            ),
            Lesson(
                course_id=course.id,
                lesson_number=3,
                title="你是哪国人？Bạn là người nước nào?",
                objective=(
                    "Biết hỏi và giới thiệu "
                    "quốc tịch."
                ),
                estimated_minutes=30,
                is_published=True,
            ),
        ]

        db.add_all(lessons)

        db.commit()

        print(
            "Đã tạo khóa HSK1 và 3 bài học đầu tiên."
        )

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    seed()