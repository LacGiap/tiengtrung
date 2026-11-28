"""Seed Bài 1 của NEW HSK1 (3.0), độc lập với bộ HSK1 legacy.

Nguồn: PDF HSK1 (3.0) do người dùng cung cấp, trang PDF 17-19
(tương ứng trang in 001-003). Chỉ seed 3 bài khóa và 12 mục từ
đánh số trong sách; chưa seed bài vè, hình, audio hoặc bài tập.

Chạy từ D:\\ChineseLearningAI\\backend:
.\\.venv\\Scripts\\python.exe .\\seed_new_hsk1_lesson1.py

Tính an toàn: giao dịch duy nhất, chạy lại không tạo dòng trùng;
không sửa/xóa dữ liệu có sẵn; dừng khi nội dung trùng khóa nhưng khác.
"""

from sqlalchemy import select

from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.vocabulary import Vocabulary
from app.models.lesson_content import LessonSection, LessonSectionLine

COURSE_CODE = "HSK1_NEW_3_0"
COURSE_TITLE = "Giáo trình NEW HSK 1 (3.0)"
LESSON_TITLE = "AI小语，你好！"
LESSON_OBJECTIVE = (
    "Có thể nghe hiểu và sử dụng được ngôn ngữ lịch sự để chào hỏi, "
    "cảm ơn và tạm biệt.\n"
    "Hiểu về nghi thức giao tiếp tiếng Trung Quốc, có thể nghe hiểu và "
    "sử dụng được đại từ nhân xưng ngôi thứ hai mang tính trang trọng “您”."
)

# (tên phần học, trang PDF, các câu: người nói, chữ Hán, Pinyin, nghĩa Việt)
DIALOGUES = [
    (
        "textbook_dialogue_1", "Bài khóa 1", 17,
        [
            ("王一飞", "AI小语，你好！", "AI Xiǎoyǔ, nǐ hǎo!", "Xin chào AI Tiểu Ngữ!"),
            ("小语", "王老师，你好！", "Wáng lǎoshī, nǐ hǎo!", "Chào cô Vương!"),
        ],
    ),
    (
        "textbook_dialogue_2", "Bài khóa 2", 18,
        [
            ("王一飞", "大家好！", "Dàjiā hǎo!", "Chào cả lớp!"),
            ("学生们", "老师，您好！", "Lǎoshī, nín hǎo!", "Chào cô ạ!"),
            ("小语", "你们好！", "Nǐmen hǎo!", "Chào các bạn!"),
            ("学生们", "你好，小语！", "Nǐ hǎo, Xiǎoyǔ!", "Chào Tiểu Ngữ!"),
        ],
    ),
    (
        "textbook_dialogue_3", "Bài khóa 3", 19,
        [
            ("学生们", "谢谢！", "Xièxie!", "Cảm ơn bạn!"),
            ("小语", "不客气！", "Bú kèqi!", "Đừng khách sáo!"),
            ("王一飞", "同学们，再见！", "Tóngxuémen, zàijiàn!", "Tạm biệt các em!"),
            ("学生们", "老师，再见！", "Lǎoshī, zàijiàn!", "Tạm biệt cô ạ!"),
        ],
    ),
]

# 12 từ đánh số trong sách, PDF 17-19. Danh từ riêng 王老师 để trong hội thoại.
# Chưa lưu nguồn từng từ qua DB vì Vocabulary chưa có source_pdf_page.
VOCABULARY = [
    ("你好", "nǐ hǎo", "xin chào, chào bạn", 17),
    ("大家", "dàjiā", "mọi người", 18),
    ("好", "hǎo", "tốt, khỏe", 18),
    ("学生", "xuéshēng", "học sinh, sinh viên", 18),
    ("们", "men", "dùng sau đại từ nhân xưng hoặc danh từ để chỉ số nhiều", 18),
    ("老师", "lǎoshī", "thầy giáo, cô giáo, giáo viên", 18),
    ("您", "nín", "ngài, ông, bà... (đại từ nhân xưng ngôi thứ hai thể hiện sự trang trọng)", 18),
    ("你们", "nǐmen", "các bạn, các anh, các chị... (đại từ nhân xưng ngôi thứ hai số nhiều)", 18),
    ("谢谢", "xièxie", "cảm ơn", 19),
    ("不客气", "bú kèqi", "đừng khách sáo, không cần khách khí", 19),
    ("同学", "tóngxué", "bạn học", 19),
    ("再见", "zàijiàn", "tạm biệt", 19),
]


def assert_same(obj, **fields):
    for field, expected in fields.items():
        if getattr(obj, field) != expected:
            raise RuntimeError(
                f"Đã tồn tại {type(obj).__name__} ID={obj.id}, "
                f"nhưng {field}={getattr(obj, field)!r} khác dữ liệu nguồn "
                f"{expected!r}. Không tự ghi đè."
            )


def run(db):
    course = db.scalar(select(Course).where(Course.code == COURSE_CODE))
    if course is None:
        course = Course(
            code=COURSE_CODE,
            title=COURSE_TITLE,
            description="NEW HSK 1 (3.0) — nguồn PDF do người học cung cấp",
            level="HSK1",
            total_lessons=15,
            is_active=False,  # Không hiện trong giao diện người học khi mới seed dở.
        )
        db.add(course)
        db.flush()
    else:
        assert_same(course, title=COURSE_TITLE, level="HSK1", total_lessons=15)

    lesson = db.scalar(select(Lesson).where(
        Lesson.course_id == course.id, Lesson.lesson_number == 1
    ))
    if lesson is None:
        lesson = Lesson(
            course_id=course.id,
            lesson_number=1,
            title=LESSON_TITLE,
            objective=LESSON_OBJECTIVE,
            estimated_minutes=30,  # Ước lượng UI, không phải số phút sách quy định.
            is_published=False,
        )
        db.add(lesson)
        db.flush()
    else:
        assert_same(lesson, title=LESSON_TITLE)

    new_sections = new_lines = new_words = 0
    for section_order, (key, title, pdf_page, lines) in enumerate(DIALOGUES, 1):
        section = db.scalar(select(LessonSection).where(
            LessonSection.lesson_id == lesson.id,
            LessonSection.section_key == key,
        ))
        if section is None:
            section = LessonSection(
                lesson_id=lesson.id,
                section_key=key,
                section_type="dialogue",
                title=title,
                order_index=section_order,
                source_type="textbook",
                source_pdf_page=pdf_page,
            )
            db.add(section)
            db.flush()
            new_sections += 1
        else:
            assert_same(section, section_type="dialogue", source_type="textbook",
                        source_pdf_page=pdf_page, title=title,
                        order_index=section_order)

        for i, (speaker, hanzi, pinyin, meaning_vi) in enumerate(lines, 1):
            line = db.scalar(select(LessonSectionLine).where(
                LessonSectionLine.section_id == section.id,
                LessonSectionLine.order_index == i,
            ))
            fields = dict(speaker=speaker, hanzi=hanzi, pinyin=pinyin,
                          meaning_vi=meaning_vi, source_pdf_page=pdf_page)
            if line is None:
                db.add(LessonSectionLine(
                    section_id=section.id, order_index=i, **fields
                ))
                new_lines += 1
            else:
                assert_same(line, **fields)

    for i, (hanzi, pinyin, meaning_vi, _pdf_page) in enumerate(VOCABULARY, 1):
        word = db.scalar(select(Vocabulary).where(
            Vocabulary.lesson_id == lesson.id,
            Vocabulary.order_index == i,
        ))
        fields = dict(hanzi=hanzi, pinyin=pinyin, meaning_vi=meaning_vi)
        if word is None:
            db.add(Vocabulary(
                lesson_id=lesson.id, order_index=i, word_type=None,
                **fields,
            ))
            new_words += 1
        else:
            assert_same(word, **fields)

    db.commit()
    print(f"OK: Khóa học {COURSE_CODE} (id={course.id}), "
          f"Bài 1 (id={lesson.id})")
    print(f"Tạo mới: {new_sections} bài khóa, {new_lines} câu thoại, "
          f"{new_words} từ vựng. Có thể chạy lại an toàn.")
    print("Chưa publish/activate khóa học mới; HSK1 legacy vẫn giữ nguyên.")


def main():
    db_generator = get_db()
    db = next(db_generator)
    try:
        run(db)
    except Exception:
        db.rollback()
        raise
    finally:
        db_generator.close()


if __name__ == "__main__":
    main()
