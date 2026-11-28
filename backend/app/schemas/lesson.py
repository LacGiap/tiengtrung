from pydantic import BaseModel, ConfigDict


class LessonResponse(BaseModel):
    id: int
    course_id: int
    lesson_number: int
    title: str
    objective: str | None = None
    estimated_minutes: int
    is_published: bool

    model_config = ConfigDict(
        from_attributes=True
    )