from pydantic import BaseModel, ConfigDict


class GrammarPointResponse(BaseModel):
    id: int
    lesson_id: int

    title: str
    structure: str | None = None
    explanation_vi: str

    example_hanzi: str | None = None
    example_pinyin: str | None = None
    example_meaning_vi: str | None = None

    order_index: int

    model_config = ConfigDict(
        from_attributes=True
    )