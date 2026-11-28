from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class LessonSectionProgressResponse(BaseModel):
    id: int
    user_id: int
    lesson_id: int
    section_key: str
    completed: bool
    score: int | None = None
    completed_at: datetime | None = None
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True
    )


class LessonSectionCompleteRequest(BaseModel):
    score: int | None = Field(
        default=None,
        ge=0,
        le=100,
    )
