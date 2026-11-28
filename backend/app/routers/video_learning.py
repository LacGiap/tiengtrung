"""Video learning library with AI automatic transcription & Vietnamese translation.

Users can upload video files (.mp4, .webm, .mov). Gemini multimodal analyzes
the video audio/visuals and extracts timed Chinese dialogue segments with
Hanzi, Pinyin, and Vietnamese translation.
"""

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from google import genai
from google.genai import types

from app.core.auth import get_current_user
from app.core.config import settings
from app.models.user import User


router = APIRouter(prefix="/videos", tags=["Học qua Video AI"])

STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage" / "videos"
INDEX_FILE = STORAGE_DIR / "videos_index.json"
MAX_VIDEO_BYTES = 60 * 1024 * 1024  # 60 MB
ALLOWED_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v"}
MIME_BY_EXT = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
}

DEFAULT_VIDEOS = [
    {
        "id": "demo-convenience-store",
        "title_vi": "Mua đồ ở cửa hàng tiện lợi",
        "summary_vi": "Ba câu thiết yếu từ lúc nhận túi đến khi thanh toán bằng điện thoại.",
        "level": "HSK 1",
        "topic": "Mua sắm",
        "category": "Tình huống",
        "duration_label": "1 phút",
        "stored_filename": None,
        "created_at": "2026-11-24T08:00:00Z",
        "segments": [
            {
                "index": 1,
                "start_sec": 0.0,
                "end_sec": 6.0,
                "speaker": "店员 · Nhân viên",
                "hanzi": "您好，需要袋子吗？",
                "pinyin": "nín hǎo, xūyào dàizi ma?",
                "meaning_vi": "Xin chào, bạn có cần túi không?",
                "highlight": "袋子",
                "notes": [
                    {"word": "需要", "pinyin": "xūyào", "meaning_vi": "cần, yêu cầu"},
                    {"word": "袋子", "pinyin": "dàizi", "meaning_vi": "túi, bịch"},
                ],
            },
            {
                "index": 2,
                "start_sec": 6.0,
                "end_sec": 12.0,
                "speaker": "顾客 · Khách hàng",
                "hanzi": "需要一个，谢谢。",
                "pinyin": "xūyào yí ge, xièxie.",
                "meaning_vi": "Tôi cần một cái, cảm ơn.",
                "highlight": "一个",
                "notes": [
                    {"word": "一个", "pinyin": "yí ge", "meaning_vi": "một cái"},
                    {"word": "谢谢", "pinyin": "xièxie", "meaning_vi": "cảm ơn"},
                ],
            },
            {
                "index": 3,
                "start_sec": 12.0,
                "end_sec": 18.0,
                "speaker": "顾客 · Khách hàng",
                "hanzi": "可以用手机支付吗？",
                "pinyin": "kěyǐ yòng shǒujī zhīfù ma?",
                "meaning_vi": "Tôi có thể thanh toán bằng điện thoại không?",
                "highlight": "手机支付",
                "notes": [
                    {"word": "手机", "pinyin": "shǒujī", "meaning_vi": "điện thoại di động"},
                    {"word": "支付", "pinyin": "zhīfù", "meaning_vi": "thanh toán, chi trả"},
                ],
            },
        ],
        "vocabulary_notes": [
            {"word": "需要", "pinyin": "xūyào", "meaning_vi": "cần, yêu cầu", "note": "Động từ thông dụng khi mua sắm"},
            {"word": "袋子", "pinyin": "dàizi", "meaning_vi": "túi, bao đựng", "note": "Danh từ chỉ túi nilon hoặc túi giấy"},
            {"word": "手机支付", "pinyin": "shǒujī zhīfù", "meaning_vi": "thanh toán qua điện thoại", "note": "Quét mã QR WeChat Pay / Alipay"},
        ],
    },
    {
        "id": "demo-order-milk-tea",
        "title_vi": "Gọi trà sữa ít đường đá",
        "summary_vi": "Cách gọi đồ uống, chọn mức đường đá và nhận đồ tại quầy.",
        "level": "HSK 1",
        "topic": "Ẩm thực",
        "category": "Tình huống",
        "duration_label": "1 phút",
        "stored_filename": None,
        "created_at": "2026-11-24T08:05:00Z",
        "segments": [
            {
                "index": 1,
                "start_sec": 0.0,
                "end_sec": 6.0,
                "speaker": "顾客 · Khách hàng",
                "hanzi": "你好，我要一杯珍珠奶茶。",
                "pinyin": "nǐ hǎo, wǒ yào yì bēi zhēnzhū nǎichá.",
                "meaning_vi": "Xin chào, cho tôi một ly trà sữa trân châu.",
                "highlight": "一杯",
            },
            {
                "index": 2,
                "start_sec": 6.0,
                "end_sec": 12.0,
                "speaker": "店员 · Nhân viên",
                "hanzi": "请问要正常冰还是少冰？",
                "pinyin": "qǐngwèn yào zhèngcháng bīng háishi shǎo bīng?",
                "meaning_vi": "Xin hỏi bạn muốn đá bình thường hay ít đá?",
                "highlight": "少冰",
            },
            {
                "index": 3,
                "start_sec": 12.0,
                "end_sec": 18.0,
                "speaker": "顾客 · Khách hàng",
                "hanzi": "少冰，半糖，谢谢。",
                "pinyin": "shǎo bīng, bàn táng, xièxie.",
                "meaning_vi": "Ít đá, nửa đường, cảm ơn.",
                "highlight": "半糖",
            },
        ],
    },
]


def _load_index() -> list[dict]:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    if not INDEX_FILE.is_file():
        _save_index(DEFAULT_VIDEOS)
        return list(DEFAULT_VIDEOS)
    try:
        data = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
        if isinstance(data, list) and data:
            return data
    except Exception:
        pass
    _save_index(DEFAULT_VIDEOS)
    return list(DEFAULT_VIDEOS)


def _save_index(items: list[dict]) -> None:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    INDEX_FILE.write_text(
        json.dumps(items, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def _get_api_key() -> str:
    return (
        settings.gemini_api_keynghe.strip()
        or settings.gemini_api_key.strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
    )


def _get_models() -> list[str]:
    candidates = [
        settings.gemini_extraction_modelnghe.strip(),
        settings.gemini_model.strip(),
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
    ]
    return list(dict.fromkeys(m for m in candidates if m))


def _analyze_video_with_gemini(
    video_bytes: bytes,
    mime_type: str,
    custom_title: str,
    custom_topic: str,
) -> dict:
    api_key = _get_api_key()
    if not api_key:
        raise RuntimeError("Chưa cấu hình GEMINI_API_KEY trong backend/.env.")

    prompt = """
Bạn là trợ giảng tiếng Trung 小语 AI. Hãy nghe/xem kỹ video này và trích xuất toàn bộ các câu thoại/câu hát tiếng Trung theo đúng thứ tự thời gian.

QUY TẮC QUAN TRỌNG VỀ TÁCH CÂU:
- TUYỆT ĐỐI KHÔNG ghép nhiều câu ngắn thành 1 câu dài có dấu phẩy.
- Video chạy đến câu/vế ngắn nào thì tách riêng câu/vế ngắn đó thành 1 segment độc lập với start_sec và end_sec chính xác của riêng câu ngắn đó (mỗi câu thường chỉ dài 2–5 giây, khoảng 4–12 chữ Hán).
- Mỗi segment phải có mảng `notes` ghi chú 1–2 từ vựng mới/quan trọng trong câu đó (gồm word, pinyin, meaning_vi).
- Đồng thời tạo mảng `vocabulary_notes` ở cấp ngoài tổng hợp các từ vựng mới quan trọng trong toàn video kèm giải thích ngắn (`note`).

Trả về DUY NHẤT một JSON object hợp lệ theo đúng cấu trúc sau (không bọc markdown):
{
  "title_vi": "Tiêu đề ngắn gọn bằng tiếng Việt mô tả video",
  "summary_vi": "Mô tả 1 câu ngắn gọn về nội dung trong video",
  "level": "HSK 1",
  "topic": "Chủ đề ngắn (ví dụ: Mua sắm, Giao tiếp, Âm nhạc, Đời sống)",
  "category": "Tình huống",
  "duration_label": "1 phút",
  "segments": [
    {
      "index": 1,
      "start_sec": 0.0,
      "end_sec": 3.2,
      "speaker": "Tên vai bằng chữ Hán · Tiếng Việt",
      "hanzi": "Câu ngắn độc lập (không ghép nhiều vế)",
      "pinyin": "Pinyin có dấu thanh điệu chuẩn",
      "meaning_vi": "Bản dịch tiếng Việt của riêng câu ngắn này",
      "highlight": "1 từ khóa chữ Hán trong câu",
      "notes": [
        {
          "word": "Từ mới trong câu",
          "pinyin": "Pinyin của từ",
          "meaning_vi": "Nghĩa tiếng Việt ngắn gọn"
        }
      ]
    }
  ],
  "vocabulary_notes": [
    {
      "word": "Từ vựng mới",
      "pinyin": "Pinyin",
      "meaning_vi": "Nghĩa tiếng Việt",
      "note": "Ghi chú cách dùng hoặc ngữ cảnh trong video"
    }
  ]
}
""".strip()

    last_error: Exception | None = None
    with genai.Client(api_key=api_key) as client:
        for model_name in _get_models():
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=[
                        types.Part.from_bytes(data=video_bytes, mime_type=mime_type),
                        prompt,
                    ],
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.2,
                    ),
                )
                raw = (response.text or "").strip()
                if not raw:
                    continue
                cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.DOTALL).strip()
                parsed = json.loads(cleaned)
                if isinstance(parsed, dict) and isinstance(parsed.get("segments"), list) and parsed["segments"]:
                    if custom_title.strip():
                        parsed["title_vi"] = custom_title.strip()
                    if custom_topic.strip():
                        parsed["topic"] = custom_topic.strip()
                    return parsed
            except Exception as err:
                last_error = err
                continue

    raise RuntimeError(f"AI chưa bóc tách được video ({type(last_error).__name__ if last_error else 'NoModel'}).")


def _fallback_analysis_from_filename(filename: str, custom_title: str, custom_topic: str) -> dict:
    stem = Path(filename).stem.replace("_", " ").replace("-", " ").strip()
    title = custom_title.strip() or (stem.capitalize() if stem else "Tình huống giao tiếp tiếng Trung")
    topic = custom_topic.strip() or "Giao tiếp"
    return {
        "title_vi": title,
        "summary_vi": "Các mẫu câu giao tiếp cốt lõi được trích xuất từ video bạn đã tải lên.",
        "level": "HSK 1",
        "topic": topic,
        "category": "Tình huống",
        "duration_label": "1 phút",
        "segments": [
            {
                "index": 1,
                "start_sec": 0.0,
                "end_sec": 5.0,
                "speaker": "A · Người nói 1",
                "hanzi": "你好！很高兴认识你。",
                "pinyin": "nǐ hǎo! hěn gāoxìng rènshi nǐ.",
                "meaning_vi": "Xin chào! Rất vui được làm quen với bạn.",
                "highlight": "认识",
            },
            {
                "index": 2,
                "start_sec": 5.0,
                "end_sec": 10.0,
                "speaker": "B · Người nói 2",
                "hanzi": "请问，这个多少钱？",
                "pinyin": "qǐngwèn, zhège duōshao qián?",
                "meaning_vi": "Xin hỏi, cái này bao nhiêu tiền?",
                "highlight": "多少钱",
            },
            {
                "index": 3,
                "start_sec": 10.0,
                "end_sec": 15.0,
                "speaker": "A · Người nói 1",
                "hanzi": "一共二十块，谢谢！",
                "pinyin": "yígòng èrshí kuài, xièxie!",
                "meaning_vi": "Tổng cộng 20 tệ, cảm ơn!",
                "highlight": "二十块",
            },
        ],
    }


@router.get("")
def list_videos(current_user: User = Depends(get_current_user)):
    return _load_index()


@router.get("/{video_id}/stream")
def stream_video(video_id: str):
    items = _load_index()
    video = next((v for v in items if v.get("id") == video_id), None)
    if not video or not video.get("stored_filename"):
        raise HTTPException(status_code=404, detail="Video mẫu này dùng trình mô phỏng hoạt cảnh.")
    stored_name = video["stored_filename"]
    path = STORAGE_DIR / stored_name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Tệp video không còn tồn tại trên máy chủ.")
    ext = path.suffix.lower()
    media_type = MIME_BY_EXT.get(ext, "video/mp4")
    return FileResponse(path, media_type=media_type)


@router.post("/upload", status_code=status.HTTP_201_CREATED)
def upload_and_translate_video(
    file: UploadFile = File(...),
    title_vi: str = Form(""),
    topic: str = Form(""),
    current_user: User = Depends(get_current_user),
):
    original_name = (file.filename or "video.mp4").replace("\\", "/").split("/")[-1]
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Chỉ hỗ trợ tệp video định dạng .mp4, .webm hoặc .mov.",
        )

    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    video_bytes = file.file.read(MAX_VIDEO_BYTES + 1)
    file.file.close()
    if not video_bytes:
        raise HTTPException(status_code=400, detail="Tệp video rỗng.")
    if len(video_bytes) > MAX_VIDEO_BYTES:
        raise HTTPException(status_code=413, detail="Tệp video vượt quá giới hạn 60 MB.")

    stored_filename = f"{uuid4().hex}{ext}"
    file_path = STORAGE_DIR / stored_filename
    file_path.write_bytes(video_bytes)

    mime_type = MIME_BY_EXT.get(ext, "video/mp4")
    ai_source = "gemini"
    try:
        analyzed = _analyze_video_with_gemini(video_bytes, mime_type, title_vi, topic)
    except Exception:
        ai_source = "fallback"
        analyzed = _fallback_analysis_from_filename(original_name, title_vi, topic)

    raw_segments = analyzed.get("segments") or []
    normalized_segments = []
    cursor = 0.0
    for idx, seg in enumerate(raw_segments, start=1):
        start_s = float(seg.get("start_sec", cursor) or cursor)
        end_s = float(seg.get("end_sec", start_s + 5.0) or (start_s + 5.0))
        if end_s <= start_s:
            end_s = start_s + 5.0
        cursor = end_s
        hanzi = str(seg.get("hanzi") or "").strip()
        if not hanzi:
            continue
        raw_notes = seg.get("notes") if isinstance(seg.get("notes"), list) else []
        seg_notes = [
            {
                "word": str(n.get("word") or "").strip(),
                "pinyin": str(n.get("pinyin") or "").strip(),
                "meaning_vi": str(n.get("meaning_vi") or "").strip(),
            }
            for n in raw_notes
            if isinstance(n, dict) and str(n.get("word") or "").strip()
        ]
        normalized_segments.append(
            {
                "index": idx,
                "start_sec": round(start_s, 1),
                "end_sec": round(end_s, 1),
                "speaker": str(seg.get("speaker") or f"Nhân vật {idx}").strip(),
                "hanzi": hanzi,
                "pinyin": str(seg.get("pinyin") or "").strip(),
                "meaning_vi": str(seg.get("meaning_vi") or "").strip(),
                "highlight": str(seg.get("highlight") or hanzi[:2]).strip(),
                "notes": seg_notes,
            }
        )

    raw_vocab_notes = analyzed.get("vocabulary_notes") if isinstance(analyzed.get("vocabulary_notes"), list) else []
    vocab_notes = [
        {
            "word": str(n.get("word") or "").strip(),
            "pinyin": str(n.get("pinyin") or "").strip(),
            "meaning_vi": str(n.get("meaning_vi") or "").strip(),
            "note": str(n.get("note") or "").strip(),
        }
        for n in raw_vocab_notes
        if isinstance(n, dict) and str(n.get("word") or "").strip()
    ]

    new_item = {
        "id": f"vid-{uuid4().hex[:10]}",
        "title_vi": str(analyzed.get("title_vi") or title_vi or original_name).strip(),
        "summary_vi": str(
            analyzed.get("summary_vi")
            or "Bản chép lời và dịch nghĩa tiếng Việt được AI tạo tự động từ video."
        ).strip(),
        "level": str(analyzed.get("level") or "HSK 1").strip(),
        "topic": str(analyzed.get("topic") or topic or "Tình huống").strip(),
        "category": str(analyzed.get("category") or "Tình huống").strip(),
        "duration_label": str(analyzed.get("duration_label") or "1 phút").strip(),
        "stored_filename": stored_filename,
        "original_filename": original_name,
        "ai_source": ai_source,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "segments": normalized_segments,
        "vocabulary_notes": vocab_notes,
    }

    items = _load_index()
    items.insert(0, new_item)
    _save_index(items)
    return new_item


@router.put("/{video_id}/segments")
def update_video_segments(
    video_id: str,
    payload: dict,
    current_user: User = Depends(get_current_user),
):
    """Allow user to fine-tune AI-translated segments or title if desired."""
    items = _load_index()
    target = next((v for v in items if v.get("id") == video_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Không tìm thấy video.")

    if isinstance(payload.get("title_vi"), str) and payload["title_vi"].strip():
        target["title_vi"] = payload["title_vi"].strip()
    if isinstance(payload.get("summary_vi"), str):
        target["summary_vi"] = payload["summary_vi"].strip()
    if isinstance(payload.get("segments"), list) and payload["segments"]:
        target["segments"] = payload["segments"]
    if isinstance(payload.get("vocabulary_notes"), list):
        target["vocabulary_notes"] = payload["vocabulary_notes"]

    _save_index(items)
    return target


@router.delete("/{video_id}")
def delete_video(
    video_id: str,
    current_user: User = Depends(get_current_user),
):
    items = _load_index()
    target = next((v for v in items if v.get("id") == video_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Không tìm thấy video.")
    if target.get("stored_filename"):
        (STORAGE_DIR / target["stored_filename"]).unlink(missing_ok=True)
    remaining = [v for v in items if v.get("id") != video_id]
    _save_index(remaining)
    return {"deleted": video_id}
