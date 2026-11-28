from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.exercise import Exercise
from app.models.lesson import Lesson


def seed():
    db = SessionLocal()

    try:
        lesson = db.scalar(
            select(Lesson).where(
                Lesson.course_id == 1,
                Lesson.lesson_number == 1,
            )
        )

        if not lesson:
            print(
                "Không tìm thấy Bài 1."
            )
            return


        existing = db.scalar(
            select(Exercise).where(
                Exercise.lesson_id
                == lesson.id
            )
        )


        if existing:
            print(
                "Bài 1 đã có bài tập."
            )
            return


        exercises = [

            Exercise(
                lesson_id=lesson.id,
                exercise_type="multiple_choice",
                question=(
                    "“你好” có nghĩa là gì?"
                ),
                options=[
                    "Xin chào",
                    "Cảm ơn",
                    "Tạm biệt",
                    "Xin lỗi",
                ],
                correct_answer="Xin chào",
                explanation_vi=(
                    "你好 (Nǐ hǎo) "
                    "có nghĩa là Xin chào."
                ),
                order_index=1,
            ),


            Exercise(
                lesson_id=lesson.id,
                exercise_type="multiple_choice",
                question=(
                    "Pinyin đúng của “你” là gì?"
                ),
                options=[
                    "nǐ",
                    "hǎo",
                    "wǒ",
                    "ma",
                ],
                correct_answer="nǐ",
                explanation_vi=(
                    "你 được đọc là nǐ, "
                    "nghĩa là bạn."
                ),
                order_index=2,
            ),


            Exercise(
                lesson_id=lesson.id,
                exercise_type="multiple_choice",
                question=(
                    "“我” có nghĩa là gì?"
                ),
                options=[
                    "Bạn",
                    "Tôi",
                    "Rất",
                    "Tốt",
                ],
                correct_answer="Tôi",
                explanation_vi=(
                    "我 (wǒ) nghĩa là "
                    "tôi hoặc mình."
                ),
                order_index=3,
            ),


            Exercise(
                lesson_id=lesson.id,
                exercise_type="multiple_choice",
                question=(
                    "Câu nào có nghĩa là "
                    "“Bạn khỏe không?”"
                ),
                options=[
                    "你好！",
                    "我很好。",
                    "你好吗？",
                    "我不好。",
                ],
                correct_answer="你好吗？",
                explanation_vi=(
                    "你好吗？ "
                    "(Nǐ hǎo ma?) "
                    "nghĩa là Bạn khỏe không?"
                ),
                order_index=4,
            ),


            Exercise(
                lesson_id=lesson.id,
                exercise_type="multiple_choice",
                question=(
                    "Trong câu “你好吗？”, "
                    "“吗” dùng để làm gì?"
                ),
                options=[
                    "Chỉ người nói",
                    "Phủ định câu",
                    "Tạo câu hỏi Yes/No",
                    "Chỉ thời gian",
                ],
                correct_answer=(
                    "Tạo câu hỏi Yes/No"
                ),
                explanation_vi=(
                    "吗 (ma) đặt cuối câu "
                    "để biến câu trần thuật "
                    "thành câu hỏi Yes/No."
                ),
                order_index=5,
            ),
        ]


        db.add_all(exercises)

        db.commit()

        print(
            "Đã thêm 5 câu hỏi cho Bài 1."
        )


    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    seed()