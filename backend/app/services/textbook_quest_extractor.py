"""Gemini Vision service for extracting textbook exercises/quests faithfully into 5 interactive HSK types."""
from __future__ import annotations

import json
import re
from typing import Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.config import settings
from app.services.ai_usage_tracker import record_ai_error, record_ai_success
from app.services.exercise_grading import (
    TF_FALSE_LABEL,
    TF_TRUE_LABEL,
    normalize_and_validate_exercise,
)

WORKING_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-3.5-flash",
    "gemini-2.5-flash",
]


class ExtractedQuestItem(BaseModel):
    exercise_type: Literal["multiple_choice", "true_false", "fill_blank", "reorder", "matching"]
    question: str = Field(description="Exact question prompt from textbook, keeping Chinese characters and clear Vietnamese instruction.")
    options: list[str] = Field(description="Options list formatted according to exercise_type.")
    correct_answer: str = Field(description="Exact correct answer string matching the exercise_type rules.")
    explanation_vi: str = Field(description="Short, clear Vietnamese explanation of why this answer is right.")
    source_label: str | None = Field(default=None, description="Original textbook exercise number/section label, e.g. 'Bài 3 - Câu 1' or '判断正误 (1)'.")


class ExtractedQuestBatch(BaseModel):
    exercises: list[ExtractedQuestItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


EXTRACTION_PROMPT = """Bạn là chuyên gia biên soạn giáo trình tiếng Trung HSK.
Hãy đọc kỹ ảnh trang bài tập sách giáo trình tiếng Trung được cung cấp và trích xuất TOÀN BỘ bài tập thành danh sách câu hỏi tương tác giữ đúng nội dung và hình thức của sách giáo trình!

QUY TẮC PHÂN LOẠI CHÍNH XÁC 5 DẠNG BÀI TẬP:
1. `true_false` — Bài phán đoán Đúng / Sai (判断正误 / 根据课文判断对错):
   - `question`: Giữ nguyên câu phát biểu chữ Hán (có thể kèm hướng dẫn ngắn tiếng Việt nếu sách có, ví dụ: "Phán đoán đúng/sai: 刘明今天没去医院上班。").
   - `options`: Luôn là `["Đúng (✓)", "Sai (✗)"]`.
   - `correct_answer`: `"Đúng (✓)"` hoặc `"Sai (✗)"`.
2. `fill_blank` — Bài chọn từ điền vào chỗ trống (选词填空 / 用所给词语填空):
   - `question`: Câu tiếng Trung có chỗ trống ghi rõ là `____` (ví dụ: `我们____打车去吧。`). Nếu một khung từ dùng cho nhiều câu nhỏ (1), (2), (3)... hãy tách mỗi câu thành 1 item `fill_blank` và đưa nguyên khung từ (4–6 từ) vào `options`.
   - `options`: Danh sách các từ trong khung từ cho sẵn (tối thiểu 2 từ, không trùng nhau).
   - `correct_answer`: Chính xác 1 từ nằm trong `options`.
3. `reorder` — Bài sắp xếp từ thành câu hoàn chỉnh (连词成句 / 组词成句):
   - `question`: Yêu cầu ngắn gọn (ví dụ: `Sắp xếp các từ sau thành câu hoàn chỉnh:` kèm gợi ý nghĩa nếu cần).
   - `options`: Danh sách các thẻ từ/cụm từ rời theo đúng thứ tự xáo trộn trong sách (ví dụ: `["打车", "我们", "去吧", "还是"]`).
   - `correct_answer`: Câu hoàn chỉnh đúng thứ tự, ngăn cách bằng dấu cách hoặc liền nhau (ví dụ: `我们 还是 打车 去吧。`).
4. `matching` — Bài ghép cặp / nối câu hỏi–đáp / nối từ–nghĩa / nối cụm từ (连线题 / 搭配 / 问答配对):
   - `question`: Tiêu đề yêu cầu ghép cặp (ví dụ: `Ghép câu hỏi bên trái với câu trả lời phù hợp bên phải`).
   - `options`: Danh sách các cặp ĐÚNG theo định dạng chính xác `"Vế trái ||| Vế phải"` (ví dụ: `["这儿好打车吗？ ||| 好打车。", "你是怎么知道的？ ||| 是网上说的。"]`).
   - `correct_answer`: Chuỗi ghép cặp chuẩn `"Vế trái 1=>Vế phải 1 | Vế trái 2=>Vế phải 2"`.
5. `multiple_choice` — Trắc nghiệm / Trả lời câu hỏi theo bài khóa / Chọn nghĩa đúng / Hoàn thành hội thoại:
   - `question`: Giữ nguyên nội dung câu hỏi trong sách (nếu là câu hỏi mở như "根据课文回答问题: 白家月爱吃哪个菜？", hãy chuyển thành trắc nghiệm 4 lựa chọn A/B/C/D bám sát bài khóa để học viên làm trực tiếp trên máy và chấm tự động!).
   - `options`: 4 lựa chọn khác nhau, tự nhiên, bám sát bài học.
   - `correct_answer`: Chính xác 1 lựa chọn nằm trong `options`.

LƯU Ý QUAN TRỌNG:
- Giữ nguyên chữ Hán chuẩn (giản thể) trong sách, không bịa nội dung ngoài ảnh/ngữ cảnh bài học.
- Viết `explanation_vi` ngắn gọn, dễ hiểu bằng tiếng Việt cho mỗi câu.
- Bỏ qua các bài tập thuần viết tay nét chữ (描红/写汉字) hoặc hoạt động thảo luận nhóm không thể chấm tự động, ghi chú vào `warnings` nếu có bỏ qua.
- Trả về JSON đúng schema được yêu cầu.
"""


def _safe_parse_json(raw_text: str) -> dict:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except Exception:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            return json.loads(cleaned[start : end + 1])
        raise


def extract_quests_from_images(
    images: list[tuple[bytes, str]],
    lesson_context: str = "",
    teacher_hint: str = "",
) -> dict:
    """Call Gemini Vision on 1..5 textbook exercise page images and return validated draft quests."""
    if not images:
        raise ValueError("Cần ít nhất 1 ảnh trang bài tập để trích xuất.")
    api_key = (getattr(settings, "gemini_api_keypdf", "") or getattr(settings, "gemini_api_key", "") or "").strip()
    if not api_key:
        raise ValueError("Chưa cấu hình GEMINI_API_KEY / GEMINI_API_KEYPDF trong backend/.env.")

    client = genai.Client(api_key=api_key)
    prompt_parts: list[object] = [EXTRACTION_PROMPT]
    if lesson_context.strip():
        prompt_parts.append(f"\nNGỮ CẢNH BÀI HỌC HIỆN TẠI (để đảm bảo đáp án khớp bài khóa & từ vựng):\n{lesson_context.strip()}\n")
    if teacher_hint.strip():
        prompt_parts.append(f"\nYÊU CẦU THÊM CỦA GIẢNG VIÊN:\n{teacher_hint.strip()}\n")

    for img_bytes, mime in images:
        prompt_parts.append(types.Part.from_bytes(data=img_bytes, mime_type=mime or "image/jpeg"))

    candidate_models: list[str] = []
    for m in WORKING_MODELS:
        if m not in candidate_models:
            candidate_models.append(m)
    default_model = (getattr(settings, "gemini_model", "") or "").strip()
    if default_model and default_model not in candidate_models:
        candidate_models.append(default_model)

    last_error: Exception | None = None
    parsed_batch: ExtractedQuestBatch | None = None
    used_model = ""

    for model_name in candidate_models:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt_parts,
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    response_mime_type="application/json",
                    response_schema=ExtractedQuestBatch,
                ),
            )
            record_ai_success("pdf", model_name, response=response)
            if getattr(response, "parsed", None) is not None:
                parsed_batch = response.parsed
            else:
                data = _safe_parse_json(getattr(response, "text", "") or "")
                parsed_batch = ExtractedQuestBatch.model_validate(data)
            used_model = model_name
            break
        except Exception as exc:
            last_error = exc
            record_ai_error("pdf", model_name, exc)
            continue

    if parsed_batch is None:
        raise RuntimeError(f"Không thể trích xuất bài tập từ AI: {last_error}")

    validated: list[dict] = []
    warnings = list(parsed_batch.warnings or [])

    for idx, item in enumerate(parsed_batch.exercises, start=1):
        try:
            etype = item.exercise_type
            opts = list(item.options or [])
            ans = item.correct_answer or ""
            # Self-heal common minor model formatting slips
            if etype == "true_false":
                opts = [TF_TRUE_LABEL, TF_FALSE_LABEL]
            etype, norm_opts, norm_ans = normalize_and_validate_exercise(
                etype, item.question, opts, ans
            )
            validated.append({
                "exercise_type": etype,
                "question": item.question.strip(),
                "options": norm_opts,
                "correct_answer": norm_ans,
                "explanation_vi": (item.explanation_vi or "").strip() or None,
                "source_label": (item.source_label or "").strip() or None,
            })
        except Exception as exc:
            warnings.append(f"Bỏ qua câu #{idx} chưa đủ định dạng ({exc}).")

    return {
        "model": used_model,
        "count": len(validated),
        "exercises": validated,
        "warnings": warnings,
    }
