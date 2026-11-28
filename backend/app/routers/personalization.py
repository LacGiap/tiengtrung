from collections import defaultdict
import hashlib
import random

from fastapi import (
    APIRouter,
    Depends,
)
from sqlalchemy import (
    select,
)
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.auth import get_current_user
from app.db.database import get_db
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.listening import UserListeningResult
from app.models.quiz_history import (
    QuizAttempt,
    QuizAttemptAnswer,
)
from app.models.user import User
from app.models.vocabulary import Vocabulary
from app.services.knowledge_classifier import (
    classify_answer,
    infer_topic,
)


class AdaptiveReviewAnswer(BaseModel):
    question_id: str
    answer: str


class AdaptiveReviewSubmitRequest(BaseModel):
    answers: list[AdaptiveReviewAnswer]


router = APIRouter(
    prefix="/personalization",
    tags=["Cá nhân hóa"],
)


def skill_level(
    score: float | None,
) -> dict:
    if score is None:
        return {
            "level": "no_data",
            "label": "Chưa có dữ liệu",
            "priority": 0,
        }

    if score < 50:
        return {
            "level": "weak",
            "label": "Cần ưu tiên",
            "priority": 3,
        }

    if score < 75:
        return {
            "level": "learning",
            "label": "Cần luyện thêm",
            "priority": 2,
        }

    return {
        "level": "good",
        "label": "Đang ổn",
        "priority": 1,
    }


def average_score(
    values: list[int],
) -> int | None:
    if not values:
        return None

    return round(
        sum(values)
        / len(values)
    )


def weakness_priority(
    *,
    total: int,
    wrong: int,
    accuracy: int,
    weighted_accuracy: int | None = None,
    repeat_wrong_attempts: int = 0,
    latest_wrong_rank: int | None = None,
) -> dict:
    if wrong <= 0:
        return {
            "priority": "normal",
            "priority_score": 0,
            "repeat_bonus": 0,
            "recency_bonus": 0,
        }

    effective_accuracy = (
        weighted_accuracy
        if weighted_accuracy is not None
        else accuracy
    )

    weakness_score = (
        100
        - effective_accuracy
    )

    # Sai cùng một nhóm ở nhiều lần Quiz khác nhau
    # được xem là điểm yếu lặp lại, không phải lỗi nhất thời.
    repeat_bonus = min(
        max(
            repeat_wrong_attempts - 1,
            0,
        )
        * 10,
        20,
    )

    # Nếu lỗi xuất hiện trong Quiz rất gần đây,
    # tăng ưu tiên nhẹ.
    if latest_wrong_rank == 0:
        recency_bonus = 10
    elif latest_wrong_rank == 1:
        recency_bonus = 7
    elif latest_wrong_rank == 2:
        recency_bonus = 4
    elif latest_wrong_rank is not None:
        recency_bonus = 2
    else:
        recency_bonus = 0

    evidence_bonus = min(
        wrong * 3,
        12,
    )

    priority_score = min(
        100,
        weakness_score
        + repeat_bonus
        + recency_bonus
        + evidence_bonus,
    )

    if (
        priority_score >= 65
        or (
            wrong >= 2
            and effective_accuracy < 70
        )
        or (
            repeat_wrong_attempts >= 2
            and effective_accuracy < 75
        )
    ):
        priority = "high"
    elif priority_score >= 35:
        priority = "medium"
    else:
        priority = "low"

    return {
        "priority": priority,
        "priority_score":
            priority_score,
        "repeat_bonus":
            repeat_bonus,
        "recency_bonus":
            recency_bonus,
    }


def _load_lesson_context(
    db: Session,
    lesson_ids: set[int],
):
    if not lesson_ids:
        return (
            {},
            {},
            {},
        )

    lessons = db.scalars(
        select(Lesson)
        .where(
            Lesson.id.in_(
                lesson_ids
            )
        )
    ).all()

    vocabularies = db.scalars(
        select(Vocabulary)
        .where(
            Vocabulary.lesson_id.in_(
                lesson_ids
            )
        )
        .order_by(
            Vocabulary.lesson_id,
            Vocabulary.order_index,
        )
    ).all()

    grammar_points = db.scalars(
        select(GrammarPoint)
        .where(
            GrammarPoint.lesson_id.in_(
                lesson_ids
            )
        )
        .order_by(
            GrammarPoint.lesson_id,
            GrammarPoint.order_index,
        )
    ).all()

    lesson_map = {
        item.id: item
        for item in lessons
    }

    vocabulary_map = defaultdict(
        list
    )

    grammar_map = defaultdict(
        list
    )

    for item in vocabularies:
        vocabulary_map[
            item.lesson_id
        ].append(item)

    for item in grammar_points:
        grammar_map[
            item.lesson_id
        ].append(item)

    return (
        lesson_map,
        vocabulary_map,
        grammar_map,
    )


def _build_knowledge_weaknesses(
    *,
    current_user: User,
    db: Session,
    attempt_limit: int = 5,
) -> dict:
    attempts = db.scalars(
        select(QuizAttempt)
        .where(
            QuizAttempt.user_id
            == current_user.id
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttempt.id.desc(),
        )
        .limit(attempt_limit)
    ).all()

    if not attempts:
        return {
            "attempts_analyzed": 0,
            "answers_analyzed": 0,
            "wrong_answers": 0,
            "skills": [],
            "topics": [],
            "knowledge_items": [],
            "top_weakness": None,
            "recent_mistakes": [],
        }

    attempt_ids = [
        item.id
        for item in attempts
    ]

    attempt_map = {
        item.id: item
        for item in attempts
    }

    # Quiz gần nhất có trọng số cao nhất.
    # 5 lần gần nhất: 1.00, 0.85, 0.70, 0.55, 0.40.
    attempt_rank_map = {
        item.id: index
        for index, item
        in enumerate(attempts)
    }

    attempt_weight_map = {
        item.id: max(
            0.40,
            1.00 - index * 0.15,
        )
        for index, item
        in enumerate(attempts)
    }

    answer_rows = db.scalars(
        select(QuizAttemptAnswer)
        .where(
            QuizAttemptAnswer.attempt_id.in_(
                attempt_ids
            )
        )
        .order_by(
            QuizAttemptAnswer.id.desc()
        )
    ).all()

    lesson_ids = {
        attempt.lesson_id
        for attempt in attempts
    }

    (
        lesson_map,
        vocabulary_map,
        grammar_map,
    ) = _load_lesson_context(
        db,
        lesson_ids,
    )

    classified_answers = []

    for answer in answer_rows:
        attempt = attempt_map.get(
            answer.attempt_id
        )

        if not attempt:
            continue

        classification = classify_answer(
            question=(
                answer.question_snapshot
                or ""
            ),
            selected_answer=(
                answer.selected_answer
            ),
            correct_answer=(
                answer.correct_answer
                or ""
            ),
            explanation_vi=(
                answer.explanation_vi
            ),
            vocabularies=(
                vocabulary_map.get(
                    attempt.lesson_id,
                    [],
                )
            ),
            grammar_points=(
                grammar_map.get(
                    attempt.lesson_id,
                    [],
                )
            ),
        )

        lesson = lesson_map.get(
            attempt.lesson_id
        )

        classified_answers.append(
            {
                "answer_id":
                    answer.id,
                "attempt_id":
                    attempt.id,
                "lesson_id":
                    attempt.lesson_id,
                "lesson_number": (
                    lesson.lesson_number
                    if lesson
                    else None
                ),
                "lesson_title": (
                    lesson.title
                    if lesson
                    else ""
                ),
                "quiz_score":
                    attempt.score,
                "is_correct":
                    answer.is_correct,
                "question":
                    answer.question_snapshot,
                "options":
                    answer.options_snapshot
                    or [],
                "selected_answer":
                    answer.selected_answer,
                "correct_answer":
                    answer.correct_answer,
                "explanation_vi":
                    answer.explanation_vi,
                "created_at":
                    attempt.created_at,
                "attempt_rank":
                    attempt_rank_map.get(
                        attempt.id,
                        0,
                    ),
                "recency_weight":
                    attempt_weight_map.get(
                        attempt.id,
                        0.40,
                    ),
                **classification,
            }
        )

    skill_groups = {}
    topic_groups = {}
    knowledge_groups = {}

    def add_group(
        groups: dict,
        key: str,
        *,
        label: str,
        row: dict,
    ):
        if key not in groups:
            groups[key] = {
                "key": key,
                "label": label,
                "total": 0,
                "correct": 0,
                "wrong": 0,
                "weighted_total": 0.0,
                "weighted_correct": 0.0,
                "weighted_wrong": 0.0,
                "wrong_attempt_ids": set(),
                "wrong_attempt_ranks": [],
                "lessons": set(),
                "knowledge_tags":
                    set(),
            }

        group = groups[key]

        group["total"] += 1

        row_weight = float(
            row.get(
                "recency_weight",
                0.40,
            )
        )

        group["weighted_total"] += (
            row_weight
        )

        if row["is_correct"]:
            group["correct"] += 1
            group["weighted_correct"] += (
                row_weight
            )
        else:
            group["wrong"] += 1
            group["weighted_wrong"] += (
                row_weight
            )
            group[
                "wrong_attempt_ids"
            ].add(
                row["attempt_id"]
            )
            group[
                "wrong_attempt_ranks"
            ].append(
                row.get(
                    "attempt_rank",
                    0,
                )
            )

        if row["lesson_number"] is not None:
            group["lessons"].add(
                row["lesson_number"]
            )

        group["knowledge_tags"].add(
            row["knowledge_tag"]
        )

    for row in classified_answers:
        add_group(
            skill_groups,
            row["skill_type"],
            label=row["skill_label"],
            row=row,
        )

        add_group(
            topic_groups,
            row["topic_key"],
            label=row["topic"],
            row=row,
        )

        knowledge_key = (
            f'{row["skill_type"]}:'
            f'{row["knowledge_tag"]}'
        )

        add_group(
            knowledge_groups,
            knowledge_key,
            label=row[
                "knowledge_label"
            ],
            row=row,
        )

    def finalize(
        groups: dict,
        *,
        only_with_wrong: bool,
    ) -> list[dict]:
        result = []

        for group in groups.values():
            if (
                only_with_wrong
                and group["wrong"] <= 0
            ):
                continue

            accuracy = round(
                (
                    group["correct"]
                    / group["total"]
                )
                * 100
            )

            weighted_accuracy = (
                round(
                    (
                        group[
                            "weighted_correct"
                        ]
                        / group[
                            "weighted_total"
                        ]
                    )
                    * 100
                )
                if group[
                    "weighted_total"
                ] > 0
                else accuracy
            )

            repeat_wrong_attempts = len(
                group[
                    "wrong_attempt_ids"
                ]
            )

            latest_wrong_rank = (
                min(
                    group[
                        "wrong_attempt_ranks"
                    ]
                )
                if group[
                    "wrong_attempt_ranks"
                ]
                else None
            )

            priority = weakness_priority(
                total=group["total"],
                wrong=group["wrong"],
                accuracy=accuracy,
                weighted_accuracy=
                    weighted_accuracy,
                repeat_wrong_attempts=
                    repeat_wrong_attempts,
                latest_wrong_rank=
                    latest_wrong_rank,
            )

            result.append(
                {
                    "key":
                        group["key"],
                    "label":
                        group["label"],
                    "total_answers":
                        group["total"],
                    "correct_answers":
                        group["correct"],
                    "wrong_answers":
                        group["wrong"],
                    "accuracy":
                        accuracy,
                    "weighted_accuracy":
                        weighted_accuracy,
                    "weakness_score":
                        100
                        - weighted_accuracy,
                    "repeat_wrong_attempts":
                        repeat_wrong_attempts,
                    "latest_wrong_rank":
                        latest_wrong_rank,
                    "weighted_wrong_evidence":
                        round(
                            group[
                                "weighted_wrong"
                            ],
                            2,
                        ),
                    "lessons":
                        sorted(
                            group[
                                "lessons"
                            ]
                        ),
                    "knowledge_tags":
                        sorted(
                            group[
                                "knowledge_tags"
                            ]
                        ),
                    **priority,
                }
            )

        result.sort(
            key=lambda item: (
                -item["priority_score"],
                -item["wrong_answers"],
                item["label"],
            )
        )

        return result

    skills = finalize(
        skill_groups,
        only_with_wrong=False,
    )

    topics = finalize(
        topic_groups,
        only_with_wrong=True,
    )

    knowledge_items = finalize(
        knowledge_groups,
        only_with_wrong=True,
    )

    recent_mistakes = [
        row
        for row in classified_answers
        if not row["is_correct"]
    ][:10]

    top_weakness = (
        topics[0]
        if topics
        else None
    )

    return {
        "attempts_analyzed":
            len(attempts),
        "weighting": {
            "method":
                "recency_and_repeat",
            "attempt_weights": [
                round(
                    attempt_weight_map[
                        item.id
                    ],
                    2,
                )
                for item in attempts
            ],
            "note": (
                "Quiz gần hơn có trọng số cao hơn; "
                "điểm yếu lặp lại ở nhiều Quiz được cộng ưu tiên."
            ),
        },
        "answers_analyzed":
            len(classified_answers),
        "wrong_answers":
            len(recent_mistakes),
        "skills":
            skills,
        "topics":
            topics,
        "knowledge_items":
            knowledge_items,
        "top_weakness":
            top_weakness,
        "recent_mistakes":
            recent_mistakes,
    }


@router.get(
    "/weaknesses",
)
def get_knowledge_weaknesses(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    return _build_knowledge_weaknesses(
        current_user=current_user,
        db=db,
    )




# =========================================================
# PHIÊN ÔN THÍCH NGHI V1
# =========================================================

def _stable_seed(
    user_id: int,
    topic_key: str,
) -> int:
    raw = (
        f"{user_id}:{topic_key}"
    ).encode("utf-8")

    digest = hashlib.sha256(
        raw
    ).hexdigest()

    return int(
        digest[:12],
        16,
    )


def _unique_values(
    values: list[str],
) -> list[str]:
    result = []

    for value in values:
        clean = (
            str(value).strip()
            if value is not None
            else ""
        )

        if (
            clean
            and clean not in result
        ):
            result.append(clean)

    return result


def _make_options(
    *,
    correct: str,
    pool: list[str],
    rng: random.Random,
    size: int = 4,
) -> list[str]:
    distractors = [
        item
        for item in _unique_values(
            pool
        )
        if item != correct
    ]

    rng.shuffle(
        distractors
    )

    options = [
        correct,
        *distractors[
            : max(
                0,
                size - 1,
            )
        ],
    ]

    # Nếu dữ liệu bài quá ít, vẫn trả các option có thật,
    # không tự bịa đáp án sai.
    rng.shuffle(
        options
    )

    return options


def _build_vocab_adaptive_questions(
    *,
    user_id: int,
    topic_key: str,
    vocabularies: list[Vocabulary],
    wrong_tags: set[str],
) -> list[dict]:
    if not vocabularies:
        return []

    rng = random.Random(
        _stable_seed(
            user_id,
            topic_key,
        )
    )

    # Từ từng sai được đưa lên trước.
    ordered = sorted(
        vocabularies,
        key=lambda item: (
            0
            if item.hanzi in wrong_tags
            else 1,
            item.order_index,
            item.id,
        ),
    )

    meanings = _unique_values(
        [
            item.meaning_vi
            for item in ordered
        ]
    )

    hanzis = _unique_values(
        [
            item.hanzi
            for item in ordered
        ]
    )

    pinyins = _unique_values(
        [
            item.pinyin
            for item in ordered
        ]
    )

    questions = []

    # Mỗi từ có thể xuất hiện ở nhiều kiểu bài,
    # nhưng không lặp nguyên câu hỏi.
    question_types = [
        "meaning",
        "hanzi",
        "pinyin",
        "meaning",
        "hanzi",
        "pinyin",
        "meaning",
        "hanzi",
    ]

    for index in range(8):
        word = ordered[
            index % len(ordered)
        ]

        question_type = (
            question_types[index]
        )

        if question_type == "meaning":
            correct = (
                word.meaning_vi
            )

            options = _make_options(
                correct=correct,
                pool=meanings,
                rng=rng,
            )

            question = (
                f'“{word.hanzi}” '
                f'({word.pinyin}) '
                "có nghĩa là gì?"
            )

            explanation = (
                f"{word.hanzi} "
                f"({word.pinyin}) "
                f"nghĩa là "
                f"{word.meaning_vi}."
            )

        elif question_type == "hanzi":
            correct = (
                word.hanzi
            )

            options = _make_options(
                correct=correct,
                pool=hanzis,
                rng=rng,
            )

            question = (
                "Chữ Hán nào có nghĩa là "
                f'“{word.meaning_vi}”?'
            )

            explanation = (
                f"{word.meaning_vi} "
                f"= {word.hanzi} "
                f"({word.pinyin})."
            )

        else:
            correct = (
                word.pinyin
            )

            options = _make_options(
                correct=correct,
                pool=pinyins,
                rng=rng,
            )

            question = (
                f'Pinyin của “{word.hanzi}” '
                "là gì?"
            )

            explanation = (
                f"{word.hanzi} đọc là "
                f"{word.pinyin}, nghĩa là "
                f"{word.meaning_vi}."
            )

        questions.append(
            {
                "question_id": (
                    f"vocab:{word.id}:"
                    f"{question_type}:"
                    f"{index + 1}"
                ),
                "question_type":
                    question_type,
                "skill_type":
                    "vocabulary",
                "knowledge_tag":
                    word.hanzi,
                "hanzi":
                    word.hanzi,
                "pinyin":
                    word.pinyin,
                "meaning_vi":
                    word.meaning_vi,
                "question":
                    question,
                "options":
                    options,
                "_correct_answer":
                    correct,
                "_explanation":
                    explanation,
            }
        )

    return questions


def _build_fallback_questions(
    *,
    weakness_data: dict,
) -> list[dict]:
    questions = []

    for index, row in enumerate(
        weakness_data.get(
            "recent_mistakes",
            [],
        )
    ):
        options = (
            row.get(
                "options"
            )
            or []
        )

        correct = row.get(
            "correct_answer"
        )

        if (
            correct
            and correct not in options
        ):
            options = [
                *options,
                correct,
            ]

        questions.append(
            {
                "question_id": (
                    f"retry:"
                    f'{row["attempt_id"]}:'
                    f'{row["answer_id"]}'
                ),
                "question_type":
                    "retry",
                "skill_type":
                    row.get(
                        "skill_type",
                        "general",
                    ),
                "knowledge_tag":
                    row.get(
                        "knowledge_tag",
                    ),
                "question":
                    row.get(
                        "question",
                        "",
                    ),
                "options":
                    options,
                "_correct_answer":
                    correct,
                "_explanation":
                    row.get(
                        "explanation_vi"
                    ),
            }
        )

    return questions[:8]


def _build_adaptive_session(
    *,
    current_user: User,
    db: Session,
) -> dict:
    weakness_data = (
        _build_knowledge_weaknesses(
            current_user=
                current_user,
            db=db,
        )
    )

    top = weakness_data.get(
        "top_weakness"
    )

    if not top:
        return {
            "available": False,
            "reason":
                "Hiện chưa có điểm yếu đủ dữ liệu để tạo phiên ôn riêng.",
            "weakness": None,
            "questions": [],
        }

    topic_key = top["key"]

    matching_mistakes = [
        item
        for item in weakness_data.get(
            "recent_mistakes",
            [],
        )
        if item.get(
            "topic_key"
        ) == topic_key
    ]

    lesson_ids = {
        item["lesson_id"]
        for item in matching_mistakes
    }

    if not lesson_ids:
        lesson_numbers = set(
            top.get(
                "lessons",
                [],
            )
        )

        lesson_rows = db.scalars(
            select(Lesson)
            .where(
                Lesson.lesson_number.in_(
                    lesson_numbers
                )
            )
        ).all()

        lesson_ids = {
            item.id
            for item in lesson_rows
        }

    wrong_tags = set()

    for item in weakness_data.get(
        "knowledge_items",
        []
    ):
        for tag in item.get(
            "knowledge_tags",
            [],
        ):
            wrong_tags.add(tag)

    vocabularies = []

    if lesson_ids:
        lesson_vocab = db.scalars(
            select(Vocabulary)
            .where(
                Vocabulary.lesson_id.in_(
                    lesson_ids
                )
            )
            .order_by(
                Vocabulary.lesson_id,
                Vocabulary.order_index,
            )
        ).all()

        for word in lesson_vocab:
            topic = infer_topic(
                word.hanzi,
                word.pinyin,
                word.meaning_vi,
            )

            if (
                topic["topic_key"]
                == topic_key
            ):
                vocabularies.append(
                    word
                )

    # Nếu classifier nhận đúng nhóm từ vựng:
    if vocabularies:
        questions = (
            _build_vocab_adaptive_questions(
                user_id=
                    current_user.id,
                topic_key=
                    topic_key,
                vocabularies=
                    vocabularies,
                wrong_tags=
                    wrong_tags,
            )
        )
    else:
        questions = (
            _build_fallback_questions(
                weakness_data=
                    weakness_data,
            )
        )

    public_questions = [
        {
            key: value
            for key, value
            in item.items()
            if not key.startswith("_")
        }
        for item in questions
    ]

    session_key = (
        f"user:{current_user.id}:"
        f"topic:{topic_key}"
    )

    return {
        "available": (
            len(public_questions) > 0
        ),
        "session_key":
            session_key,
        "weakness": {
            "topic_key":
                topic_key,
            "topic":
                top["label"],
            "accuracy":
                top["accuracy"],
            "weighted_accuracy":
                top.get(
                    "weighted_accuracy",
                    top["accuracy"],
                ),
            "repeat_wrong_attempts":
                top.get(
                    "repeat_wrong_attempts",
                    0,
                ),
            "wrong_answers":
                top[
                    "wrong_answers"
                ],
            "priority":
                top["priority"],
            "priority_score":
                top[
                    "priority_score"
                ],
            "knowledge_tags":
                top.get(
                    "knowledge_tags",
                    [],
                ),
        },
        "estimated_minutes": (
            max(
                3,
                round(
                    len(
                        public_questions
                    )
                    * 0.6
                ),
            )
        ),
        "question_count":
            len(
                public_questions
            ),
        "questions":
            public_questions,
        "_grading_questions":
            questions,
    }


@router.get(
    "/adaptive-review",
)
def get_adaptive_review(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    session = (
        _build_adaptive_session(
            current_user=
                current_user,
            db=db,
        )
    )

    # Không trả đáp án đúng ra frontend trước khi nộp.
    session.pop(
        "_grading_questions",
        None,
    )

    return session


@router.post(
    "/adaptive-review/submit",
)
def submit_adaptive_review(
    data: AdaptiveReviewSubmitRequest,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    session = (
        _build_adaptive_session(
            current_user=
                current_user,
            db=db,
        )
    )

    grading_questions = (
        session.get(
            "_grading_questions",
            [],
        )
    )

    submitted = {
        item.question_id:
            item.answer
        for item in data.answers
    }

    results = []
    correct_count = 0

    for question in grading_questions:
        question_id = (
            question[
                "question_id"
            ]
        )

        selected = submitted.get(
            question_id
        )

        correct_answer = (
            question.get(
                "_correct_answer"
            )
        )

        correct = (
            selected
            == correct_answer
        )

        if correct:
            correct_count += 1

        results.append(
            {
                "question_id":
                    question_id,
                "correct":
                    correct,
                "selected_answer":
                    selected,
                "correct_answer":
                    correct_answer,
                "explanation_vi":
                    question.get(
                        "_explanation"
                    ),
                "knowledge_tag":
                    question.get(
                        "knowledge_tag"
                    ),
            }
        )

    total = len(
        grading_questions
    )

    score = (
        round(
            (
                correct_count
                / total
            )
            * 100
        )
        if total > 0
        else 0
    )

    if score >= 85:
        next_action = (
            "Điểm yếu này đã cải thiện tốt. "
            "Có thể giảm ưu tiên và tiếp tục học."
        )
        status = "improved"

    elif score >= 65:
        next_action = (
            "Đã tiến bộ nhưng chưa ổn định. "
            "Nên ôn lại ngắn một lần nữa."
        )
        status = "improving"

    else:
        next_action = (
            "Điểm yếu vẫn còn rõ. "
            "Nên tiếp tục ưu tiên chủ đề này "
            "và đổi dạng câu luyện."
        )
        status = "still_weak"

    return {
        "session_key":
            session.get(
                "session_key"
            ),
        "weakness":
            session.get(
                "weakness"
            ),
        "total_questions":
            total,
        "correct_answers":
            correct_count,
        "score":
            score,
        "status":
            status,
        "next_action":
            next_action,
        "results":
            results,
        "note":
            (
                "Adaptive Review V1 đang chấm theo luật backend. "
                "Kết quả phiên ôn chưa được lưu lịch sử; "
                "bước tiếp theo sẽ thêm lịch sử Adaptive Review."
            ),
    }


@router.get(
    "/profile",
)
def get_personalization_profile(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    # =====================================================
    # QUIZ
    # =====================================================
    quiz_attempts = db.scalars(
        select(QuizAttempt)
        .where(
            QuizAttempt.user_id
            == current_user.id
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttempt.id.desc(),
        )
        .limit(5)
    ).all()

    quiz_scores = [
        item.score
        for item in quiz_attempts
    ]

    quiz_average = average_score(
        quiz_scores
    )

    quiz_level = skill_level(
        quiz_average
    )

    # =====================================================
    # LISTENING
    # =====================================================
    listening_rows = db.scalars(
        select(UserListeningResult)
        .where(
            UserListeningResult.user_id
            == current_user.id
        )
        .order_by(
            UserListeningResult.updated_at.desc()
        )
    ).all()

    listening_scores = [
        item.latest_score
        for item in listening_rows
        if item.attempts > 0
    ]

    listening_average = average_score(
        listening_scores
    )

    listening_level = skill_level(
        listening_average
    )

    # =====================================================
    # CÂU QUIZ SAI GẦN NHẤT
    # =====================================================
    wrong_rows = db.execute(
        select(
            QuizAttemptAnswer,
            QuizAttempt,
        )
        .join(
            QuizAttempt,
            QuizAttempt.id
            == QuizAttemptAnswer.attempt_id,
        )
        .where(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttemptAnswer.is_correct
            .is_(False),
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttemptAnswer.id.desc(),
        )
        .limit(10)
    ).all()

    recent_wrong_answers = [
        {
            "attempt_id": attempt.id,
            "lesson_id": attempt.lesson_id,
            "quiz_score": attempt.score,
            "exercise_id": answer.exercise_id,
            "exercise_type": answer.exercise_type,
            "question": answer.question_snapshot,
            "selected_answer": answer.selected_answer,
            "correct_answer": answer.correct_answer,
            "explanation_vi": answer.explanation_vi,
            "created_at": attempt.created_at,
        }
        for answer, attempt in wrong_rows
    ]

    # =====================================================
    # ĐIỂM YẾU THEO BÀI
    # =====================================================
    lesson_quiz_scores: dict[
        int,
        list[int],
    ] = defaultdict(list)

    all_quiz_attempts = db.scalars(
        select(QuizAttempt)
        .where(
            QuizAttempt.user_id
            == current_user.id
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttempt.id.desc(),
        )
    ).all()

    for attempt in all_quiz_attempts:
        scores = lesson_quiz_scores[
            attempt.lesson_id
        ]

        if len(scores) < 3:
            scores.append(
                attempt.score
            )

    listening_by_lesson = {
        item.lesson_id:
            item.latest_score
        for item in listening_rows
        if item.attempts > 0
    }

    lesson_ids = set(
        lesson_quiz_scores.keys()
    ) | set(
        listening_by_lesson.keys()
    )

    lesson_map = {}

    if lesson_ids:
        lesson_rows = db.scalars(
            select(Lesson)
            .where(
                Lesson.id.in_(
                    lesson_ids
                )
            )
        ).all()

        lesson_map = {
            item.id: item
            for item in lesson_rows
        }

    lesson_profiles = []

    for lesson_id in lesson_ids:
        quiz_score = average_score(
            lesson_quiz_scores.get(
                lesson_id,
                [],
            )
        )

        listening_score = (
            listening_by_lesson.get(
                lesson_id
            )
        )

        quiz_info = skill_level(
            quiz_score
        )

        listening_info = skill_level(
            listening_score
        )

        priorities = [
            (
                "quiz",
                quiz_info["priority"],
                quiz_score,
            ),
            (
                "listening",
                listening_info["priority"],
                listening_score,
            ),
        ]

        priorities.sort(
            key=lambda item:
                item[1],
            reverse=True,
        )

        weakest_skill = (
            priorities[0][0]
            if priorities[0][1] > 0
            else None
        )

        lesson = lesson_map.get(
            lesson_id
        )

        lesson_profiles.append(
            {
                "lesson_id":
                    lesson_id,
                "lesson_number": (
                    lesson.lesson_number
                    if lesson
                    else None
                ),
                "lesson_title": (
                    lesson.title
                    if lesson
                    else ""
                ),
                "quiz": {
                    "score":
                        quiz_score,
                    **quiz_info,
                },
                "listening": {
                    "score":
                        listening_score,
                    **listening_info,
                },
                "weakest_skill":
                    weakest_skill,
                "priority_score":
                    max(
                        quiz_info[
                            "priority"
                        ],
                        listening_info[
                            "priority"
                        ],
                    ),
            }
        )

    lesson_profiles.sort(
        key=lambda item: (
            -item[
                "priority_score"
            ],
            item[
                "lesson_number"
            ]
            if item[
                "lesson_number"
            ] is not None
            else 9999,
        )
    )

    # =====================================================
    # PHÂN TÍCH KIẾN THỨC YẾU
    # =====================================================
    knowledge_weaknesses = (
        _build_knowledge_weaknesses(
            current_user=
                current_user,
            db=db,
        )
    )

    top_knowledge_weakness = (
        knowledge_weaknesses.get(
            "top_weakness"
        )
    )

    # =====================================================
    # GỢI Ý DETERMINISTIC
    # =====================================================
    recommendations = []

    if top_knowledge_weakness:
        recommendations.append(
            {
                "type":
                    "knowledge_weakness",
                "priority":
                    top_knowledge_weakness[
                        "priority"
                    ],
                "title":
                    (
                        "Ôn lại "
                        + top_knowledge_weakness[
                            "label"
                        ]
                    ),
                "reason": (
                    f'Độ chính xác có trọng số ở nhóm '
                    f'"{top_knowledge_weakness["label"]}" '
                    f'là '
                    f'{top_knowledge_weakness.get("weighted_accuracy", top_knowledge_weakness["accuracy"])}% '
                    f'với '
                    f'{top_knowledge_weakness["wrong_answers"]} '
                    f'câu sai.'
                ),
                "action":
                    "Ôn đúng nhóm kiến thức này trước rồi làm một phiên luyện thích nghi.",
            }
        )

    if (
        listening_average is not None
        and listening_average < 75
    ):
        recommendations.append(
            {
                "type":
                    "listening",
                "priority": (
                    "very_high"
                    if listening_average < 50
                    else "high"
                ),
                "title":
                    "Ưu tiên luyện nghe",
                "reason": (
                    f"Điểm nghe gần đây trung bình "
                    f"{listening_average}%."
                ),
                "action":
                    "Làm lại phần nghe của các bài có điểm thấp.",
            }
        )

    if (
        quiz_average is not None
        and quiz_average < 80
    ):
        recommendations.append(
            {
                "type":
                    "quiz",
                "priority": (
                    "very_high"
                    if quiz_average < 50
                    else "high"
                ),
                "title":
                    "Ôn lại các câu Quiz sai",
                "reason": (
                    f"Điểm Quiz gần đây trung bình "
                    f"{quiz_average}%."
                ),
                "action":
                    "Xem lại câu sai rồi làm lại Quiz.",
            }
        )

    if recent_wrong_answers:
        recommendations.append(
            {
                "type":
                    "wrong_answers",
                "priority":
                    "high",
                "title":
                    "Sửa lỗi sai gần đây",
                "reason": (
                    f"Có "
                    f"{len(recent_wrong_answers)} "
                    f"câu sai gần nhất cần xem lại."
                ),
                "action":
                    "Đọc đáp án đúng và giải thích của từng câu.",
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "type":
                    "continue",
                "priority":
                    "normal",
                "title":
                    "Tiếp tục bài học tiếp theo",
                "reason":
                    "Các dữ liệu hiện có chưa cho thấy điểm yếu nổi bật.",
                "action":
                    "Tiếp tục học và duy trì ôn tập định kỳ.",
            }
        )

    # =====================================================
    # KỸ NĂNG YẾU NHẤT TOÀN CỤC
    # =====================================================
    skill_candidates = [
        {
            "skill": "quiz",
            "score": quiz_average,
            **quiz_level,
        },
        {
            "skill": "listening",
            "score": listening_average,
            **listening_level,
        },
    ]

    skill_candidates_with_data = [
        item
        for item in skill_candidates
        if item["score"] is not None
    ]

    weakest_skill = None

    if skill_candidates_with_data:
        weakest_skill = min(
            skill_candidates_with_data,
            key=lambda item:
                item["score"],
        )

    return {
        "user_id":
            current_user.id,
        "skills": {
            "quiz": {
                "average_score":
                    quiz_average,
                "attempts_used":
                    len(quiz_scores),
                **quiz_level,
            },
            "listening": {
                "average_score":
                    listening_average,
                "lessons_used":
                    len(
                        listening_scores
                    ),
                **listening_level,
            },
        },
        "weakest_skill":
            weakest_skill,
        "knowledge_weakness":
            top_knowledge_weakness,
        "knowledge_weaknesses": {
            "topics":
                knowledge_weaknesses[
                    "topics"
                ][:5],
            "knowledge_items":
                knowledge_weaknesses[
                    "knowledge_items"
                ][:10],
        },
        "recent_wrong_answers":
            recent_wrong_answers,
        "lesson_profiles":
            lesson_profiles,
        "recommendations":
            recommendations,
    }


@router.get(
    "/lessons/{lesson_id}",
)
def get_lesson_personalization(
    lesson_id: int,
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(get_db),
):
    lesson = db.get(
        Lesson,
        lesson_id,
    )

    quiz_attempts = db.scalars(
        select(QuizAttempt)
        .where(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttempt.lesson_id
            == lesson_id,
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttempt.id.desc(),
        )
        .limit(3)
    ).all()

    quiz_score = average_score(
        [
            item.score
            for item in quiz_attempts
        ]
    )

    listening = db.scalar(
        select(UserListeningResult)
        .where(
            UserListeningResult.user_id
            == current_user.id,
            UserListeningResult.lesson_id
            == lesson_id,
        )
    )

    listening_score = (
        listening.latest_score
        if listening
        and listening.attempts > 0
        else None
    )

    wrong_rows = db.execute(
        select(
            QuizAttemptAnswer,
            QuizAttempt,
        )
        .join(
            QuizAttempt,
            QuizAttempt.id
            == QuizAttemptAnswer.attempt_id,
        )
        .where(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttempt.lesson_id
            == lesson_id,
            QuizAttemptAnswer.is_correct
            .is_(False),
        )
        .order_by(
            QuizAttempt.created_at.desc(),
            QuizAttemptAnswer.id.desc(),
        )
        .limit(10)
    ).all()

    quiz_info = skill_level(
        quiz_score
    )

    listening_info = skill_level(
        listening_score
    )

    return {
        "lesson_id":
            lesson_id,
        "lesson_number": (
            lesson.lesson_number
            if lesson
            else None
        ),
        "lesson_title": (
            lesson.title
            if lesson
            else ""
        ),
        "quiz": {
            "average_score":
                quiz_score,
            "attempts":
                len(
                    quiz_attempts
                ),
            **quiz_info,
        },
        "listening": {
            "latest_score":
                listening_score,
            "attempts": (
                listening.attempts
                if listening
                else 0
            ),
            **listening_info,
        },
        "wrong_answers": [
            {
                "attempt_id":
                    attempt.id,
                "exercise_id":
                    answer.exercise_id,
                "question":
                    answer.question_snapshot,
                "selected_answer":
                    answer.selected_answer,
                "correct_answer":
                    answer.correct_answer,
                "explanation_vi":
                    answer.explanation_vi,
                "created_at":
                    attempt.created_at,
            }
            for answer, attempt
            in wrong_rows
        ],
    }
