"""AI Speaking Tutor (Luyện nói tự do cùng Gia sư AI 小语).

Provides natural voice conversation turns with Gemini, inline speaking feedback
(grammar/natural phrasing suggestions), quick reply hints for learners who get
stuck, and an end-of-session speaking evaluation summary.
"""

import hashlib
import json
import logging
import os
import re
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.db.database import get_db
from app.models import UserProfile
from app.models.user import User
from app.services.ai_usage_tracker import record_ai_error, record_ai_success

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/ai-speaking",
    tags=["Luyện nói cùng Gia sư AI"],
)


class SpeakingHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    hanzi: str = ""
    meaning_vi: str = ""


class SpeakingTurnRequest(BaseModel):
    topic: str = Field(default="free_talk", max_length=60)
    custom_topic: str = Field(default="", max_length=200)
    level: Literal["hsk1", "natural"] = "hsk1"
    user_text: str = Field(..., min_length=1, max_length=1000)
    history: list[SpeakingHistoryItem] = Field(default_factory=list)


class SpeakingSummaryRequest(BaseModel):
    topic: str = Field(default="free_talk", max_length=60)
    custom_topic: str = Field(default="", max_length=200)
    level: Literal["hsk1", "natural"] = "hsk1"
    history: list[SpeakingHistoryItem] = Field(default_factory=list)


class SpeakingTtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    voice: Literal["xiaoxiao", "yunxi", "xiaoyi"] = "xiaoxiao"
    rate: float = Field(default=0.92, ge=0.55, le=1.35)


NEURAL_VOICES: dict[str, str] = {
    "xiaoxiao": "zh-CN-XiaoxiaoNeural",
    "yunxi": "zh-CN-YunxiNeural",
    "xiaoyi": "zh-CN-XiaoyiNeural",
}


TOPIC_DESCRIPTIONS: dict[str, str] = {
    "free_talk": "Tám chuyện tự do về đời sống hàng ngày, sở thích, ăn uống, phim ảnh, cảm xúc hôm nay.",
    "career": "Bàn về công việc tương lai, nghề nghiệp mơ ước, giới thiệu bản thân, đi làm hoặc phỏng vấn công ty Trung Quốc.",
    "study": "Trò chuyện về việc học tập, đời sống sinh viên/học sinh, lý do học tiếng Trung, kế hoạch thi HSK.",
    "daily_life": "Giao tiếp thực tế ngoài đời: đi quán cà phê/trà sữa, mua sắm, đi du lịch, kết bạn mới.",
    "custom": "Chủ đề tùy chọn do học viên tự đặt.",
}


def _get_api_key() -> str:
    return (
        settings.gemini_api_keynoi.strip()
        or settings.gemini_api_key.strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
    )


def _get_models() -> list[str]:
    candidates = [
        settings.gemini_extraction_modelnoi.strip(),
        "gemini-3.5-flash-lite",
        "gemini-3.6-flash",
        "gemini-3.8-flash",
        settings.gemini_model.strip(),
        "gemini-3.5-flash",
    ]
    return list(dict.fromkeys(m for m in candidates if m))


class SpeakingFeedbackSchema(BaseModel):
    is_natural: bool = True
    praise_vi: str = ""
    better_hanzi: str = ""
    better_pinyin: str = ""
    better_vi: str = ""
    tip_vi: str = ""


class SpeakingSuggestionSchema(BaseModel):
    hanzi: str
    pinyin: str
    meaning_vi: str


class SpeakingTurnSchema(BaseModel):
    reply_hanzi: str
    reply_pinyin: str
    reply_vi: str
    feedback: SpeakingFeedbackSchema
    suggestions: list[SpeakingSuggestionSchema]
    mood: str = "celebrating"


class SpeakingSummarySchema(BaseModel):
    overall_score: int
    fluency_score: int
    grammar_score: int
    vocab_score: int
    summary_vi: str
    strengths_vi: list[str]
    improvements_vi: list[str]
    key_phrases: list[SpeakingSuggestionSchema]


def _safe_parse_json(raw: str) -> dict | None:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.DOTALL).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start : end + 1]
    # Remove trailing commas before } or ]
    cleaned = re.sub(r",\s*([}\]])", r"\1", cleaned)
    try:
        parsed = json.loads(cleaned, strict=False)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    return None


def _call_gemini_json(
    prompt: str,
    temperature: float = 0.65,
    schema: type[BaseModel] | None = None,
) -> dict | None:
    api_key = _get_api_key()
    if not api_key:
        return None

    config_kwargs: dict = {
        "response_mime_type": "application/json",
        "temperature": temperature,
    }
    if schema is not None:
        config_kwargs["response_schema"] = schema

    with genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=16_000,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    ) as client:
        for model_name in _get_models():
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(**config_kwargs),
                )
                raw = (response.text or "").strip()
                if not raw:
                    continue
                parsed = _safe_parse_json(raw)
                if parsed:
                    record_ai_success("speaking", model_name, response)
                    return parsed
                raise ValueError(f"Unparseable JSON from {model_name}: {raw[:120]}")
            except Exception as err:
                record_ai_error("speaking", model_name, err)
                logger.warning(
                    "AI speaking model=%s failed: %s", model_name, type(err).__name__
                )
                continue
    return None


def _build_profile_hint(db: Session, user_id: int) -> str:
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
    if not profile:
        return "Học viên người Việt, đang luyện phản xạ giao tiếp tiếng Trung."
    return (
        f"Học viên trình độ hiện tại {profile.current_level or 'HSK 1'}, "
        f"mục tiêu {profile.target_level or 'HSK 2'}, "
        f"mục đích học: {profile.learning_goal or 'giao tiếp tự tin'}."
    )


@router.post("/turn")
def speaking_turn(
    payload: SpeakingTurnRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    topic_desc = (
        payload.custom_topic.strip()
        if payload.topic == "custom" and payload.custom_topic.strip()
        else TOPIC_DESCRIPTIONS.get(payload.topic, TOPIC_DESCRIPTIONS["free_talk"])
    )
    profile_hint = _build_profile_hint(db, current_user.id)

    level_rule = (
        "CẤP ĐỘ HSK 1 (Dễ nghe, dễ nói): Dùng từ vựng HSK 1-2 quen thuộc, mỗi lượt chỉ nói 1–2 câu ngắn gọn (tối đa ~25 chữ Hán), tự nhiên, ấm áp và luôn kết thúc bằng 1 câu hỏi gợi mở dễ trả lời."
        if payload.level == "hsk1"
        else "CẤP ĐỘ GIAO TIẾP TỰ NHIÊN (HSK 2-4): Trò chuyện tự nhiên như bạn bè bản xứ, dùng khẩu ngữ đời thường (ví dụ: 挺好的, 其实, 顺便, 慢慢来...), mỗi lượt 2–3 câu sinh động và luôn đặt 1 câu hỏi mở để học viên có hứng nói tiếp."
    )

    history_lines = []
    for item in payload.history[-10:]:
        speaker = "Học viên" if item.role == "user" else "小语 AI"
        history_lines.append(f"- {speaker}: {item.hanzi}")
    history_block = "\n".join(history_lines) if history_lines else "(Bắt đầu hội thoại)"

    prompt = f"""
Bạn là **小语 (Xiǎoyǔ)** — gia sư kiêm người bạn bản xứ Trung Quốc cực kỳ thân thiện, hài hước và giỏi lắng nghe.
Bạn đang gọi thoại luyện nói trực tiếp với học viên người Việt.

THÔNG TIN NGỮ CẢNH:
- {profile_hint}
- Chủ đề cuộc trò chuyện: {topic_desc}
- {level_rule}

LỊCH SỬ HỘI THOẠI GẦN ĐÂY:
{history_block}

CÂU HỌC VIÊN VỪA NÓI (có thể là chữ Hán, Pinyin hoặc xen lẫn tiếng Việt nếu họ bí từ):
"{payload.user_text.strip()}"

NHIỆM VỤ BẮT BUỘC (PHẢI BÁM SÁT TRỌNG TÂM CÂU HỌC VIÊN VỪA NÓI):
1. `reply_hanzi`: BẮT BUỘC phản hồi trực tiếp đúng chủ thể/ý mà học viên vừa nhắc tới! TUYỆT ĐỐI KHÔNG trả lời chung chung lạc đề.
   - Ví dụ: Nếu học viên nói "大家好我喜欢米饭" -> phải phản ứng trực tiếp về **米饭 (cơm)** (ví dụ: "哈哈，我也超级喜欢吃米饭！你吃米饭的时候最喜欢配什么菜呀？").
   - Nếu học viên nói về công việc/phim/trà sữa/học tập -> phải xoáy sâu trực tiếp vào đúng chi tiết đó và hỏi tiếp 1 câu tự nhiên, thân mật.
   - Nếu học viên nói bằng tiếng Việt vì bí từ -> vẫn hiểu đúng ý, đáp lại ấm áp bằng tiếng Trung và chỉ họ cách diễn đạt ý đó.
2. `feedback`: Soi kỹ đúng câu học viên vừa nói:
   - Nếu có lỗi ngữ pháp, thiếu động từ (VD: "我喜欢米饭" thiếu "吃" -> "我喜欢吃米饭"), hoặc sai ngữ cảnh (VD: đang gọi 1-1 mà chào "大家好" thay vì "你好"), đặt `is_natural: false`, chỉ rõ lỗi trong `tip_vi` và đưa câu sửa đúng vào `better_hanzi`, `better_pinyin`, `better_vi`.
   - Nếu câu đã chuẩn và tự nhiên, đặt `is_natural: true`, khen cụ thể điểm hay trong `praise_vi` và gợi ý 1 cách nâng cấp câu đúng chủ đề họ vừa nói.
3. `suggestions`: Đưa đúng 3 câu trả lời mẫu ngắn gọn, khớp TRỰC TIẾP với câu hỏi bạn vừa đặt ra trong `reply_hanzi`.
4. `mood`: chọn 1 trong `"greeting"`, `"celebrating"`, `"helping"`, `"love"`, `"thinking"`.
""".strip()

    parsed = _call_gemini_json(prompt, temperature=0.6, schema=SpeakingTurnSchema)
    if parsed and parsed.get("reply_hanzi"):
        mood = str(parsed.get("mood") or "helping").strip().lower()
        if mood not in {"greeting", "celebrating", "helping", "love", "thinking"}:
            mood = "helping"
        parsed["mood"] = mood
        return parsed

    # Safe fallback if Gemini is temporarily unavailable
    return {
        "reply_hanzi": "听起来很不错！你可以多告诉我一点吗？你最喜欢什么？",
        "reply_pinyin": "Tīng qǐlái hěn búcuò! Nǐ kěyǐ duō gàosu wǒ yìdiǎn ma? Nǐ zuì xǐhuan shénme?",
        "reply_vi": "Nghe hay quá! Cậu có thể kể thêm cho tớ một chút không? Cậu thích nhất điều gì?",
        "feedback": {
            "is_natural": True,
            "praise_vi": "Cậu đã mạnh dạn mở lời rất tốt! Cứ duy trì nhịp nói tự nhiên nhé.",
            "better_hanzi": "我觉得很有意思，以后我也想试试。",
            "better_pinyin": "Wǒ juéde hěn yǒu yìsi, yǐhòu wǒ yě xiǎng shìshi.",
            "better_vi": "Mình thấy rất thú vị, sau này mình cũng muốn thử.",
            "tip_vi": "Thêm từ nối như 其实 (thật ra) hoặc 我觉得 (mình thấy) sẽ làm câu nói mượt như người bản xứ.",
        },
        "suggestions": [
            {
                "hanzi": "我最喜欢学习汉语和看电影。",
                "pinyin": "Wǒ zuì xǐhuan xuéxí Hànyǔ hé kàn diànyǐng.",
                "meaning_vi": "Mình thích nhất là học tiếng Trung và xem phim.",
            },
            {
                "hanzi": "以后我想找一份好工作。",
                "pinyin": "Yǐhòu wǒ xiǎng zhǎo yí fèn hǎo gōngzuò.",
                "meaning_vi": "Sau này mình muốn tìm một công việc tốt.",
            },
            {
                "hanzi": "今天我有点忙，但是很开心。",
                "pinyin": "Jīntiān wǒ yǒudiǎn máng, dànshì hěn kāixīn.",
                "meaning_vi": "Hôm nay mình hơi bận nhưng rất vui.",
            },
        ],
        "mood": "helping",
    }


@router.post("/summary")
def speaking_summary(
    payload: SpeakingSummaryRequest,
    current_user: User = Depends(get_current_user),
):
    user_turns = [h for h in payload.history if h.role == "user" and h.hanzi.strip()]
    turn_count = len(user_turns)
    coins_earned = min(60, max(15, turn_count * 10))

    transcript = "\n".join(
        f"- {'Học viên' if h.role == 'user' else '小语'}: {h.hanzi}"
        for h in payload.history[-24:]
    )

    prompt = f"""
Bạn là gia sư tiếng Trung 小语 AI. Hãy đánh giá buổi luyện nói tự do vừa kết thúc của học viên người Việt.

Chủ đề: {payload.custom_topic or payload.topic}
Cấp độ: {payload.level}
Số lượt học viên đã nói: {turn_count}

NỘI DUNG HỘI THOẠI:
{transcript or "(Hội thoại ngắn)"}

Trả về DUY NHẤT JSON hợp lệ (không markdown):
{{
  "overall_score": 85,
  "fluency_score": 84,
  "grammar_score": 82,
  "vocab_score": 88,
  "summary_vi": "Nhận xét tổng quan 2 câu ấm áp, cụ thể dựa trên những gì học viên vừa nói",
  "strengths_vi": ["Điểm mạnh 1", "Điểm mạnh 2"],
  "improvements_vi": ["Gợi ý cải thiện 1", "Gợi ý cải thiện 2"],
  "key_phrases": [
    {{ "hanzi": "Cụm từ / mẫu câu hay 1", "pinyin": "Pinyin", "meaning_vi": "Nghĩa Việt" }},
    {{ "hanzi": "Cụm từ / mẫu câu hay 2", "pinyin": "Pinyin", "meaning_vi": "Nghĩa Việt" }},
    {{ "hanzi": "Cụm từ / mẫu câu hay 3", "pinyin": "Pinyin", "meaning_vi": "Nghĩa Việt" }}
  ]
}}
""".strip()

    parsed = _call_gemini_json(prompt, temperature=0.45, schema=SpeakingSummarySchema)
    if parsed and parsed.get("summary_vi"):
        parsed["coins_earned"] = coins_earned
        parsed["turns_spoken"] = turn_count
        return parsed

    base_score = min(94, 72 + turn_count * 4)
    return {
        "overall_score": base_score,
        "fluency_score": base_score,
        "grammar_score": max(70, base_score - 2),
        "vocab_score": min(95, base_score + 2),
        "summary_vi": f"Tuyệt vời! Bạn đã hoàn thành {turn_count} lượt trò chuyện tự nhiên cùng 小语. Phản xạ giao tiếp của bạn đang tiến bộ rõ rệt!",
        "strengths_vi": [
            "Dám chủ động diễn đạt ý tưởng bằng tiếng Trung.",
            "Duy trì mạch hội thoại tự nhiên với gia sư AI.",
        ],
        "improvements_vi": [
            "Thử mở rộng câu dài hơn bằng từ nối 因为…所以… (vì… nên…) hoặc 但是 (nhưng).",
            "Nghe lại giọng mẫu của 小语 và nhại lại ngữ điệu từng câu.",
        ],
        "key_phrases": [
            {"hanzi": "我觉得挺好的", "pinyin": "wǒ juéde tǐng hǎo de", "meaning_vi": "Mình thấy khá ổn / hay đấy"},
            {"hanzi": "以后我想……", "pinyin": "yǐhòu wǒ xiǎng...", "meaning_vi": "Sau này mình muốn..."},
            {"hanzi": "慢慢来，没关系", "pinyin": "mànman lái, méi guānxi", "meaning_vi": "Cứ từ từ thôi, không sao đâu"},
        ],
        "coins_earned": coins_earned,
        "turns_spoken": turn_count,
    }


TTS_CACHE_DIR = Path(__file__).resolve().parents[2] / "storage" / "tts_cache"


async def _synthesize_edge_tts_mp3(text: str, voice: str = "xiaoxiao", rate: float = 0.92) -> bytes:
    cleaned = text.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Nội dung đọc trống.")
    if len(cleaned) > 600:
        cleaned = cleaned[:600]

    voice_name = NEURAL_VOICES.get(voice, "zh-CN-XiaoxiaoNeural")
    pct = int(round((rate - 1.0) * 100))
    pct = max(-40, min(35, pct))
    rate_str = f"{pct:+d}%"

    cache_key = hashlib.sha256(f"{voice_name}|{rate_str}|{cleaned}".encode("utf-8")).hexdigest()
    TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = TTS_CACHE_DIR / f"{cache_key}.mp3"
    if cache_path.is_file() and cache_path.stat().st_size > 200:
        return cache_path.read_bytes()

    try:
        import edge_tts  # type: ignore
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="edge-tts chưa khả dụng trên máy chủ.",
        ) from exc

    try:
        communicator = edge_tts.Communicate(text=cleaned, voice=voice_name, rate=rate_str)
        chunks: list[bytes] = []
        async for chunk in communicator.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                chunks.append(chunk["data"])
        audio_bytes = b"".join(chunks)
        if not audio_bytes:
            raise RuntimeError("Empty TTS stream")
        try:
            cache_path.write_bytes(audio_bytes)
        except OSError:
            pass
        return audio_bytes
    except Exception as exc:
        logger.warning("Neural TTS failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="Không thể tạo giọng nói Neural lúc này.",
        ) from exc


@router.api_route("/tts-stream", methods=["GET", "HEAD"])
async def speaking_tts_stream(
    text: str = Query(..., min_length=1, max_length=600),
    voice: Literal["xiaoxiao", "yunxi", "xiaoyi"] = Query(default="xiaoxiao"),
    rate: float = Query(default=0.88, ge=0.55, le=1.35),
):
    """Direct GET/HEAD MP3 stream for HTMLAudioElement & Android MediaPlayer playback."""
    audio_bytes = await _synthesize_edge_tts_mp3(text=text, voice=voice, rate=rate)
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "public, max-age=604800",
            "Accept-Ranges": "bytes",
            "Content-Length": str(len(audio_bytes)),
        },
    )


@router.post("/tts")
async def speaking_tts(
    payload: SpeakingTtsRequest,
    current_user: User = Depends(get_current_user),
):
    """Synthesize natural human-like Mandarin speech via Edge Neural TTS."""
    audio_bytes = await _synthesize_edge_tts_mp3(
        text=payload.text,
        voice=payload.voice,
        rate=payload.rate,
    )
    return Response(content=audio_bytes, media_type="audio/mpeg")
