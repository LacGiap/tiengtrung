from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.learning_event import LearningEvent
from app.models.listening import ListeningExercise


def summarize_activity(events):
    listening = {}
    quiz_retries = 0
    for item_id, question, kind, correct in events:
        if kind == "quiz_retry":
            quiz_retries += 1
            continue
        if item_id is None:
            continue
        item = listening.setdefault(item_id, {
            "id": item_id, "question": question, "plays": 0, "hints": 0, "submissions": 0,
            "wrong_submissions": 0, "latest_correct": None,
        })
        if kind == "listen_play":
            item["plays"] += 1
        elif kind == "listen_hint":
            item["hints"] += 1
        elif kind == "listen_submit":
            if item["submissions"] == 0:
                item["latest_correct"] = correct
            item["submissions"] += 1
            item["wrong_submissions"] += int(correct is False)
    ranked = sorted(listening.values(), key=lambda item: (
        item["latest_correct"] is False, item["wrong_submissions"], item["hints"], item["plays"]
    ), reverse=True)
    return {"quiz_retries": quiz_retries, "listening_items": ranked[:10]}


def load_tutor_activity(db: Session, user_id: int, lesson_id: int) -> dict:
    events = db.execute(
        select(LearningEvent.listening_id, ListeningExercise.question, LearningEvent.kind, LearningEvent.correct)
        .outerjoin(ListeningExercise, ListeningExercise.id == LearningEvent.listening_id)
        .where(
            LearningEvent.user_id == user_id,
            LearningEvent.lesson_id == lesson_id,
            LearningEvent.created_at >= datetime.now(timezone.utc) - timedelta(days=14),
        )
        .order_by(LearningEvent.created_at.desc(), LearningEvent.id.desc())
        .limit(500)
    )
    return summarize_activity(events)
