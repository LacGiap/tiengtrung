from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class LessonProgressUpdate(BaseModel):
    progress_percent: int = Field(
        ge=0,
        le=100,
    )


class LessonProgressResponse(BaseModel):
    id: int
    user_id: int
    lesson_id: int

    status: str
    progress_percent: int
    stage_key: str | None = None

    started_at: datetime | None = None
    completed_at: datetime | None = None
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True
    )
