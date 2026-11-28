from datetime import datetime, timedelta, timezone
import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.models.learning_event import LearningEvent
from app.models.listening import ListeningExercise
from app.services.tutor_activity import load_tutor_activity, summarize_activity


class TutorActivityTests(unittest.TestCase):
    def test_counts_actions_and_preserves_latest_result(self):
        summary = summarize_activity([
            (1, "First", "listen_submit", True),
            (1, "First", "listen_hint", None),
            (1, "First", "listen_play", None),
            (1, "First", "listen_submit", False),
            (2, "Second", "listen_submit", False),
            (3, "Third", "listen_play", None),
            (None, None, "quiz_retry", None),
        ])
        second, first, third = summary["listening_items"]
        self.assertEqual(second["id"], 2)
        self.assertFalse(second["latest_correct"])
        self.assertTrue(first["latest_correct"])
        self.assertEqual((first["plays"], first["hints"], first["wrong_submissions"]), (1, 1, 1))
        self.assertIsNone(third["latest_correct"])
        self.assertEqual(summary["quiz_retries"], 1)

    def test_queries_only_current_student_and_lesson(self):
        engine = create_engine("sqlite://")
        metadata = LearningEvent.metadata
        metadata.create_all(engine, tables=[ListeningExercise.__table__, LearningEvent.__table__])
        with Session(engine) as db:
            db.add_all([
                LearningEvent(user_id=1, lesson_id=5, kind="quiz_retry"),
                LearningEvent(user_id=2, lesson_id=5, kind="quiz_retry"),
                LearningEvent(user_id=1, lesson_id=6, kind="quiz_retry"),
                LearningEvent(
                    user_id=1, lesson_id=5, kind="quiz_retry",
                    created_at=datetime.now(timezone.utc) - timedelta(days=15),
                ),
            ])
            db.commit()
            self.assertEqual(load_tutor_activity(db, 1, 5), {
                "quiz_retries": 1, "listening_items": [],
            })
            self.assertEqual(load_tutor_activity(db, 3, 5)["quiz_retries"], 0)
        engine.dispose()
