from pydantic import BaseModel, ConfigDict


class ExerciseResponse(BaseModel):
    id: int
    lesson_id: int
    exercise_type: str
    question: str
    options: list[str]
    order_index: int

    model_config = ConfigDict(
        from_attributes=True
    )


class ExerciseAnswer(BaseModel):
    exercise_id: int
    answer: str


class QuizSubmitRequest(BaseModel):
    answers: list[ExerciseAnswer]


class QuizResultItem(BaseModel):
    exercise_id: int
    correct: bool
    correct_answer: str
    explanation_vi: str | None = None


class QuizResultResponse(BaseModel):
    total_questions: int
    correct_answers: int
    score: int
    passed: bool
    results: list[QuizResultItem]