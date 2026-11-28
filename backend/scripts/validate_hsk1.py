import json
from collections import Counter
from pathlib import Path


DATA_FILE = (
    Path(__file__).resolve().parents[1]
    / "data"
    / "hsk1_lessons.json"
)


def validate():
    with open(
        DATA_FILE,
        "r",
        encoding="utf-8",
    ) as file:
        data = json.load(file)

    lessons = data.get("lessons", [])

    errors = []
    warnings = []

    # =====================================
    # KIỂM TRA SỐ BÀI
    # =====================================

    if len(lessons) != 20:
        errors.append(
            f"HSK1 phải có 20 bài, "
            f"hiện có {len(lessons)} bài."
        )

    lesson_numbers = [
        lesson.get("lesson_number")
        for lesson in lessons
    ]

    expected_numbers = list(
        range(1, 21)
    )

    if lesson_numbers != expected_numbers:
        errors.append(
            "lesson_number phải chạy "
            "liên tục từ 1 đến 20."
        )

    # =====================================
    # KIỂM TRA TỪ VỰNG
    # =====================================

    all_words = []

    for lesson in lessons:
        lesson_number = lesson.get(
            "lesson_number"
        )

        vocabularies = lesson.get(
            "vocabularies",
            [],
        )

        if len(vocabularies) != 15:
            errors.append(
                f"Bài {lesson_number}: "
                f"có {len(vocabularies)} từ, "
                "yêu cầu 15 từ."
            )

        for index, word in enumerate(
            vocabularies,
            start=1,
        ):
            hanzi = word.get("hanzi")
            pinyin = word.get("pinyin")
            meaning = word.get(
                "meaning_vi"
            )

            if not hanzi:
                errors.append(
                    f"Bài {lesson_number}, "
                    f"từ #{index}: thiếu hanzi."
                )

            if not pinyin:
                errors.append(
                    f"Bài {lesson_number}, "
                    f"{hanzi}: thiếu pinyin."
                )

            if not meaning:
                errors.append(
                    f"Bài {lesson_number}, "
                    f"{hanzi}: thiếu nghĩa Việt."
                )

            if hanzi:
                all_words.append(
                    (
                        hanzi,
                        lesson_number,
                    )
                )

            # Kiểm tra ví dụ
            example_hanzi = word.get(
                "example_hanzi"
            )

            example_pinyin = word.get(
                "example_pinyin"
            )

            example_meaning = word.get(
                "example_meaning_vi"
            )

            if not (
                example_hanzi
                and example_pinyin
                and example_meaning
            ):
                warnings.append(
                    f"Bài {lesson_number}: "
                    f"{hanzi} chưa có đủ ví dụ."
                )

    # =====================================
    # KIỂM TRA TỪ TRÙNG
    # =====================================

    counts = Counter(
        word
        for word, _
        in all_words
    )

    duplicates = [
        word
        for word, count
        in counts.items()
        if count > 1
    ]

    if duplicates:
        errors.append(
            "Có từ mới bị trùng giữa "
            "các bài: "
            + ", ".join(duplicates)
        )

    # =====================================
    # KIỂM TRA NGỮ PHÁP
    # =====================================

    for lesson in lessons:
        lesson_number = lesson[
            "lesson_number"
        ]

        grammar_points = lesson.get(
            "grammar_points",
            [],
        )

        if len(grammar_points) < 2:
            warnings.append(
                f"Bài {lesson_number}: "
                "có ít hơn 2 điểm ngữ pháp."
            )

        for index, grammar in enumerate(
            grammar_points,
            start=1,
        ):
            if not grammar.get("title"):
                errors.append(
                    f"Bài {lesson_number}, "
                    f"ngữ pháp #{index}: "
                    "thiếu title."
                )

            if not grammar.get(
                "explanation_vi"
            ):
                errors.append(
                    f"Bài {lesson_number}, "
                    f"ngữ pháp #{index}: "
                    "thiếu giải thích."
                )

    # =====================================
    # KIỂM TRA QUIZ
    # =====================================

    for lesson in lessons:
        lesson_number = lesson[
            "lesson_number"
        ]

        exercises = lesson.get(
            "exercises",
            [],
        )

        if len(exercises) != 5:
            errors.append(
                f"Bài {lesson_number}: "
                f"có {len(exercises)} câu quiz, "
                "yêu cầu 5 câu."
            )

        for index, exercise in enumerate(
            exercises,
            start=1,
        ):
            question = exercise.get(
                "question"
            )

            options = exercise.get(
                "options",
                [],
            )

            correct_answer = (
                exercise.get(
                    "correct_answer"
                )
            )

            if not question:
                errors.append(
                    f"Bài {lesson_number}, "
                    f"câu #{index}: "
                    "thiếu câu hỏi."
                )

            if len(options) < 2:
                errors.append(
                    f"Bài {lesson_number}, "
                    f"câu #{index}: "
                    "không đủ đáp án."
                )

            if correct_answer not in options:
                errors.append(
                    f"Bài {lesson_number}, "
                    f"câu #{index}: "
                    "correct_answer không nằm "
                    "trong options."
                )

    # =====================================
    # KẾT QUẢ
    # =====================================

    print()
    print("=" * 50)
    print("KIỂM TRA DỮ LIỆU HSK1")
    print("=" * 50)

    print(
        f"Tổng số bài: "
        f"{len(lessons)}"
    )

    print(
        f"Tổng từ mới: "
        f"{len(all_words)}"
    )
    

    total_exercises = sum(
    len(
        lesson.get(
            "exercises",
            []
        )
    )
    for lesson in lessons
)


    print()

    if errors:
        print("❌ LỖI:")
        for error in errors:
            print(
                f"  - {error}"
            )
    else:
        print(
            "✅ Không phát hiện lỗi "
            "nghiêm trọng."
        )

    print()

    if warnings:
        print(
            f"⚠ Có {len(warnings)} "
            "cảnh báo."
        )

        print(
            "Phần lớn hiện tại là "
            "các từ chưa có câu ví dụ."
        )

        for warning in warnings[:10]:
            print(
                f"  - {warning}"
            )

        if len(warnings) > 10:
            print(
                f"  ... và "
                f"{len(warnings) - 10} "
                "cảnh báo khác."
            )
    else:
        print(
            "✅ Không có cảnh báo."
        )

    print()
    print("=" * 50)

    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    validate()