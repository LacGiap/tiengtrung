from pydantic import BaseModel, ConfigDict


class CourseResponse(BaseModel):
    id: int
    code: str
    title: str
    description: str | None = None
    level: str
    total_lessons: int
    is_active: bool

    model_config = ConfigDict(
        from_attributes=True
    )