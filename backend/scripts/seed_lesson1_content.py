from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.vocabulary import Vocabulary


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
            print("Không tìm thấy Bài 1.")
            return

        existing_vocabulary = db.scalar(
            select(Vocabulary).where(
                Vocabulary.lesson_id == lesson.id
            )
        )

        if existing_vocabulary:
            print(
                "Bài 1 đã có nội dung, không tạo lại."
            )
            return

        vocabularies = [
            Vocabulary(
                lesson_id=lesson.id,
                hanzi="你",
                pinyin="nǐ",
                meaning_vi="bạn",
                word_type="đại từ",
                example_hanzi="你好！",
                example_pinyin="Nǐ hǎo!",
                example_meaning_vi="Xin chào!",
                order_index=1,
            ),
            Vocabulary(
                lesson_id=lesson.id,
                hanzi="好",
                pinyin="hǎo",
                meaning_vi="tốt, khỏe",
                word_type="tính từ",
                example_hanzi="你好吗？",
                example_pinyin="Nǐ hǎo ma?",
                example_meaning_vi="Bạn khỏe không?",
                order_index=2,
            ),
            Vocabulary(
                lesson_id=lesson.id,
                hanzi="我",
                pinyin="wǒ",
                meaning_vi="tôi, mình",
                word_type="đại từ",
                example_hanzi="我很好。",
                example_pinyin="Wǒ hěn hǎo.",
                example_meaning_vi="Tôi rất khỏe.",
                order_index=3,
            ),
            Vocabulary(
                lesson_id=lesson.id,
                hanzi="很",
                pinyin="hěn",
                meaning_vi="rất",
                word_type="phó từ",
                example_hanzi="我很好。",
                example_pinyin="Wǒ hěn hǎo.",
                example_meaning_vi="Tôi rất khỏe.",
                order_index=4,
            ),
            Vocabulary(
                lesson_id=lesson.id,
                hanzi="吗",
                pinyin="ma",
                meaning_vi="không? / à?",
                word_type="trợ từ nghi vấn",
                example_hanzi="你好吗？",
                example_pinyin="Nǐ hǎo ma?",
                example_meaning_vi="Bạn khỏe không?",
                order_index=5,
            ),
        ]

        grammar_points = [
            GrammarPoint(
                lesson_id=lesson.id,
                title="Câu hỏi với 吗",
                structure="Câu trần thuật + 吗？",
                explanation_vi=(
                    "Thêm 吗 (ma) vào cuối câu "
                    "để tạo câu hỏi Có/Không."
                ),
                example_hanzi="你好吗？",
                example_pinyin="Nǐ hǎo ma?",
                example_meaning_vi="Bạn khỏe không?",
                order_index=1,
            ),
            GrammarPoint(
                lesson_id=lesson.id,
                title="很 + tính từ",
                structure="Chủ ngữ + 很 + Tính từ",
                explanation_vi=(
                    "Trong câu miêu tả đơn giản, "
                    "很 thường đứng trước tính từ."
                ),
                example_hanzi="我很好。",
                example_pinyin="Wǒ hěn hǎo.",
                example_meaning_vi="Tôi rất khỏe.",
                order_index=2,
            ),
        ]

        db.add_all(vocabularies)
        db.add_all(grammar_points)

        db.commit()

        print(
            "Đã thêm từ vựng và ngữ pháp cho Bài 1."
        )

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    seed()