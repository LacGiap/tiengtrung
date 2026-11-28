"""
Chạy sau khi migrate và làm thử ít nhất 1 Quiz:

    python check_quiz_history.py
"""

from sqlalchemy import func, select

from app.db.database import SessionLocal
from app.models.quiz_history import (
    QuizAttempt,
    QuizAttemptAnswer,
)


def main():
    db = SessionLocal()

    try:
        attempts = db.scalar(
            select(
                func.count(QuizAttempt.id)
            )
        )

        answers = db.scalar(
            select(
                func.count(
                    QuizAttemptAnswer.id
                )
            )
        )

        wrong = db.scalar(
            select(
                func.count(
                    QuizAttemptAnswer.id
                )
            ).where(
                QuizAttemptAnswer.is_correct
                .is_(False)
            )
        )

        print(
            f"Quiz attempts: {attempts}"
        )
        print(
            f"Quiz answers: {answers}"
        )
        print(
            f"Wrong answers: {wrong}"
        )

    finally:
        db.close()


if __name__ == "__main__":
    main()
