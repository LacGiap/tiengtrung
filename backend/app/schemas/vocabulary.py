from pydantic import BaseModel, ConfigDict


class VocabularyResponse(BaseModel):
    id: int
    lesson_id: int

    hanzi: str
    pinyin: str
    meaning_vi: str

    word_type: str | None = None

    example_hanzi: str | None = None
    example_pinyin: str | None = None
    example_meaning_vi: str | None = None

    order_index: int

    model_config = ConfigDict(
        from_attributes=True
    )