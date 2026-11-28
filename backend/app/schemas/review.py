from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class VocabularyReviewAnswerRequest(BaseModel):
    quality: int = Field(
        ge=0,
        le=3,
        description=(
            "0 = Quên, 1 = Khó, "
            "2 = Nhớ, 3 = Rất dễ"
        ),
    )


class VocabularyReviewResponse(BaseModel):
    id: int
    user_id: int
    vocabulary_id: int
    status: str
    review_count: int
    correct_streak: int
    interval_days: int
    next_review_at: datetime
    last_reviewed_at: datetime | None = None

    model_config = ConfigDict(
        from_attributes=True
    )


class DueVocabularyReviewResponse(BaseModel):
    review_id: int
    vocabulary_id: int

    lesson_id: int
    lesson_number: int

    hanzi: str
    pinyin: str
    meaning_vi: str

    example_hanzi: str | None = None
    example_pinyin: str | None = None
    example_meaning_vi: str | None = None

    status: str
    review_count: int
    correct_streak: int
    interval_days: int
    next_review_at: datetime


class VocabularyReviewStatsResponse(BaseModel):
    total_learning: int
    due_now: int
    mastered: int
