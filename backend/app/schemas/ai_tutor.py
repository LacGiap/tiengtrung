from pydantic import BaseModel, Field


class AITutorHistoryItem(BaseModel):
    role: str = Field(
        pattern="^(user|assistant)$"
    )
    content: str = Field(
        min_length=1,
        max_length=4000,
    )


class AITutorRequest(BaseModel):
    message: str = Field(
        min_length=1,
        max_length=4000,
    )
    lesson_id: int | None = None
    history: list[AITutorHistoryItem] = []


class AITutorResponse(BaseModel):
    answer: str
    model: str
    lesson_id: int | None = None
