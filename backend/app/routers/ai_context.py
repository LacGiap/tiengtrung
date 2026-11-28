import os
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, status
from google import genai
from google.genai import types
from google.genai.errors import ServerError
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.models.user import User


load_dotenv()


router = APIRouter(
    prefix="/ai",
    tags=["AI Tutor"],
)


class VocabularyContext(BaseModel):
    hanzi: str
    pinyin: str = ""
    meaning_vi: str = ""
    word_type: str | None = None
    example_hanzi: str | None = None
    example_pinyin: str | None = None
    example_meaning_vi: str | None = None


class LessonContext(BaseModel):
    lesson_id: int
    lesson_number: int | None = None
    lesson_title: str = ""
    lesson_objective: str | None = None


class AIExplainRequest(BaseModel):
    question: str = Field(
        min_length=1,
        max_length=1000,
    )

    current_level: str | None = None

    lesson: LessonContext

    vocabulary: VocabularyContext | None = None


class AIExplainResponse(BaseModel):
    answer: str


def get_client():
    api_key = os.getenv(
        "GEMINI_API_KEY"
    )

    if not api_key:
        raise RuntimeError(
            "Chưa cấu hình GEMINI_API_KEY."
        )

    return genai.Client(
        api_key=api_key
    )


# Ưu tiên model nhẹ trước để phản hồi nhanh.
# Nếu model nhẹ lỗi mới fallback sang model mạnh hơn.
AI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.7-flash",
    "gemini-3.8-flash",
]


def call_ai(
    prompt: str,
) -> str:
    client = get_client()
    last_error = None

    # Mỗi model chỉ thử 1 lần.
    # Tránh retry + sleep làm người học chờ lâu.
    for model in AI_MODELS:
        try:
            response = (
                client.models.generate_content(
                    model=model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        temperature=0.35,
                        max_output_tokens=650,
                        thinking_config=
                        types.ThinkingConfig(
                            thinking_level="low"
                        ),
                    ),
                )
            )

            if (
                response.text
                and response.text.strip()
            ):
                return (
                    response.text.strip()
                )

        except ServerError as error:
            last_error = error
            continue

        except Exception as error:
            last_error = error
            continue

    raise RuntimeError(
        "AI hiện chưa thể xử lý yêu cầu."
    ) from last_error


def build_prompt(
    data: AIExplainRequest,
) -> str:

    level = (
        data.current_level
        or "HSK 1"
    )

    lesson = data.lesson
    word = data.vocabulary

    word_context = (
        "Không có từ vựng cụ thể."
    )

    if word:
        word_context = (
            f"Từ: {word.hanzi} | "
            f"Pinyin: {word.pinyin} | "
            f"Nghĩa: {word.meaning_vi} | "
            f"Loại từ: {word.word_type or 'chưa ghi'} | "
            f"Ví dụ: {word.example_hanzi or 'chưa có'} | "
            f"Pinyin ví dụ: {word.example_pinyin or 'chưa có'} | "
            f"Nghĩa ví dụ: {word.example_meaning_vi or 'chưa có'}"
        )

    return f"""
Bạn là 小语 AI, trợ giảng tiếng Trung cho người Việt.

Trình độ: {level}
Bài {lesson.lesson_number or lesson.lesson_id}: {lesson.lesson_title}
Mục tiêu bài: {lesson.lesson_objective or "Chưa có"}

Ngữ cảnh:
{word_context}

Câu hỏi:
{data.question}

Trả lời ngắn gọn, dễ hiểu, ưu tiên đúng ngữ cảnh bài hiện tại.
Nếu có tiếng Trung mới, luôn kèm Pinyin và nghĩa Việt.
Nếu hỏi về một từ: nêu nghĩa, cách dùng, 2 ví dụ ngắn và một lưu ý nếu cần.
Không dùng bảng dài. Không giải thích lan man.
""".strip()


@router.post(
    "/context-explain",
    response_model=AIExplainResponse,
)
def explain_with_context(
    data: AIExplainRequest,
    current_user: User = Depends(
        get_current_user
    ),
):
    # current_user được dùng để bắt buộc đăng nhập.
    # Không để frontend gọi AI ẩn danh.
    if not current_user:
        raise HTTPException(
            status_code=
            status.HTTP_401_UNAUTHORIZED,
            detail="Bạn cần đăng nhập.",
        )

    try:
        answer = call_ai(
            build_prompt(data)
        )

        return {
            "answer": answer,
        }

    except RuntimeError as error:
        raise HTTPException(
            status_code=
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(error),
        ) from error
