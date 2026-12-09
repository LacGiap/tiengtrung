
from pydantic import BaseModel, ConfigDict


class LessonSectionLineResponse(BaseModel):
    id: int
    section_id: int
    speaker: str | None = None

    hanzi: str
    pinyin: str
    meaning_vi: str

    order_index: int
    source_pdf_page: int | None = None

    model_config = ConfigDict(from_attributes=True)


class LessonSectionResponse(BaseModel):
    id: int
    lesson_id: int

    section_key: str
    section_type: str
    title: str | None = None
    order_index: int

    source_type: str
    source_pdf_page: int | None = None
    image_url: str | None = None

    lines: list[LessonSectionLineResponse]

    model_config = ConfigDict(from_attributes=True)
