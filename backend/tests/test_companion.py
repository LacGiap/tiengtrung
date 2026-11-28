import unittest
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.lesson import Lesson
from app.models.listening import UserListeningResult
from app.models.quiz_history import QuizAttempt
from app.models.user_lesson_progress import UserLessonProgress
from app.routers.learning import LessonPosition, save_lesson_position
from app.services.companion import companion_lessons, companion_summary, tutor_context
from types import SimpleNamespace


class CompanionTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        tables = [m.__table__ for m in (Course, Lesson, QuizAttempt, UserListeningResult, UserLessonProgress)]
        Course.metadata.create_all(engine, tables=tables)
        self.db = Session(engine)
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)
        self.user = SimpleNamespace(id=1, role="student")
        self.db.add(Course(id=1, code="test", title="Sơ cấp", level="HSK1", is_active=True))
        self.db.add_all([Lesson(id=i, course_id=1, lesson_number=i, title=f"Chủ đề {i}", is_published=i != 3)
                         for i in range(1, 5)])
        self.db.commit()
        self.now = datetime.now(timezone.utc)

    def attempt(self, user, lesson, correct, minute=0):
        self.db.add(QuizAttempt(user_id=user, lesson_id=lesson, correct_count=correct, total_questions=20,
                                score=5 * correct, passed=correct >= 16, created_at=self.now + timedelta(minutes=minute)))
        self.db.commit()

    def test_counts_latest_quiz_and_supersedes_old_reminder(self):
        self.attempt(2, 2, 0)
        self.attempt(1, 3, 0)
        self.attempt(1, 1, 7)
        rows = companion_lessons(self.db, 1)
        self.assertEqual([r["id"] for r in rows], [1])
        self.assertEqual(companion_summary(rows)["review"]["quiz"]["wrong"], 13)
        self.attempt(1, 1, 20, 1)
        self.assertIsNone(companion_summary(companion_lessons(self.db, 1))["review"])

    def test_resume_position_and_review_can_reference_different_lessons(self):
        self.attempt(1, 1, 18)
        self.db.add(UserListeningResult(user_id=1, lesson_id=1, latest_correct=3, latest_total=4))
        self.db.commit()
        save_lesson_position(2, LessonPosition(stage_key="vocab:23", stage_label="你好"), self.user, self.db)
        rows = companion_lessons(self.db, 1)
        summary, _, answer = tutor_context(rows, 2, "Bài 1 mình sai bao nhiêu câu?")
        self.assertEqual(summary["review"]["id"], 1)
        self.assertEqual(summary["resume"]["stage_key"], "vocab:23")
        self.assertIn("2/20", answer)
        self.assertIn("1/4", answer)
        self.assertIn("你好", tutor_context(rows, None, "Mình đang học dở bài nào?")[2])
        self.assertFalse(companion_lessons(self.db, 99))

    def test_revisiting_keeps_completion_and_legacy_listening_is_unknown(self):
        self.db.add(UserLessonProgress(user_id=1, lesson_id=2, progress_percent=100, status="completed"))
        self.db.add(UserListeningResult(user_id=1, lesson_id=2, latest_score=75))
        self.db.commit()
        save_lesson_position(2, LessonPosition(stage_key="quiz", stage_label="Quiz"), self.user, self.db)
        rows = companion_lessons(self.db, 1)
        self.assertIsNone(companion_summary(rows)["resume"])
        self.assertEqual(rows[0]["percent"], 100)
        self.assertIn("chưa lưu số câu sai", tutor_context(rows, 2, "Thống kê")[2])
