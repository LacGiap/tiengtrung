r"""
Tạo 3 bài luyện nghe cho mỗi Lesson từ câu ví dụ của Vocabulary.

Chạy:
    cd D:\ChineseLearningAI\backend
    .\.venv\Scripts\Activate.ps1
    python seed_listening.py
"""

from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.lesson import Lesson
from app.models.listening import ListeningExercise
from app.models.vocabulary import Vocabulary


def clean_text(value):
    if value is None:
        return ""
    return str(value).strip()


def build_options(
    correct: str,
    pool: list[str],
) -> list[str]:
    options = [correct]

    for candidate in pool:
        candidate = clean_text(candidate)

        if (
            candidate
            and candidate not in options
        ):
            options.append(candidate)

        if len(options) == 4:
            break

    # Trường hợp dữ liệu bài quá ít, thêm distractor an toàn.
    fallbacks = [
        "Tôi chưa hiểu câu này.",
        "Đây là một câu hỏi khác.",
        "Nội dung không được nhắc tới.",
        "Người nói đang chào hỏi.",
    ]

    for candidate in fallbacks:
        if (
            candidate not in options
            and len(options) < 4
        ):
            options.append(candidate)

    # Xoay vị trí đáp án đúng theo độ dài để không luôn nằm A.
    shift = len(correct) % len(options)

    return (
        options[shift:]
        + options[:shift]
    )


def main():
    db = SessionLocal()

    try:
        lessons = db.scalars(
            select(Lesson)
            .where(
                Lesson.is_published.is_(True)
            )
            .order_by(
                Lesson.lesson_number
            )
        ).all()

        total_created = 0

        for lesson in lessons:
            existing = db.scalars(
                select(ListeningExercise)
                .where(
                    ListeningExercise.lesson_id
                    == lesson.id
                )
            ).all()

            if existing:
                print(
                    f"Bài {lesson.lesson_number}: "
                    f"đã có {len(existing)} câu nghe -> bỏ qua"
                )
                continue

            vocabularies = db.scalars(
                select(Vocabulary)
                .where(
                    Vocabulary.lesson_id
                    == lesson.id
                )
                .order_by(
                    Vocabulary.order_index
                )
            ).all()

            usable = [
                word
                for word in vocabularies
                if clean_text(
                    word.example_hanzi
                )
                and clean_text(
                    word.example_meaning_vi
                )
            ]

            if not usable:
                print(
                    f"Bài {lesson.lesson_number}: "
                    "không có câu ví dụ -> bỏ qua"
                )
                continue

            meaning_pool = [
                clean_text(
                    word.example_meaning_vi
                )
                for word in usable
            ]

            selected = usable[:3]

            for index, word in enumerate(
                selected,
                start=1,
            ):
                correct = clean_text(
                    word.example_meaning_vi
                )

                options = build_options(
                    correct,
                    meaning_pool[index:]
                    + meaning_pool[:index],
                )

                item = ListeningExercise(
                    lesson_id=lesson.id,
                    audio_text=clean_text(
                        word.example_hanzi
                    ),
                    audio_pinyin=clean_text(
                        word.example_pinyin
                    ) or None,
                    audio_meaning=correct,
                    question=(
                        "Câu bạn vừa nghe có nghĩa là gì?"
                    ),
                    options=options,
                    correct_answer=correct,
                    explanation_vi=(
                        "Nghe lại câu, chú ý từ khóa "
                        f"“{word.hanzi}” ({word.pinyin})."
                    ),
                    order_index=index,
                )

                db.add(item)
                total_created += 1

            db.commit()

            print(
                f"Bài {lesson.lesson_number}: "
                f"đã tạo {len(selected)} câu nghe"
            )

        print(
            f"\nHoàn tất: đã tạo {total_created} câu luyện nghe."
        )

    finally:
        db.close()


if __name__ == "__main__":
    main()
