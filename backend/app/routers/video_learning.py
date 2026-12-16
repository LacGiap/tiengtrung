"""Video learning library with AI automatic transcription & Vietnamese translation.

Users can upload video files (.mp4, .webm, .mov). Gemini multimodal analyzes
the video audio/visuals and extracts timed Chinese dialogue segments with
Hanzi, Pinyin, and Vietnamese translation.
"""

import json
import os
import re
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.core.config import settings
from app.models.user import User
from app.services.ai_usage_tracker import record_ai_error, record_ai_success


router = APIRouter(prefix="/videos", tags=["Học qua Video AI"])

STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage" / "videos"
INDEX_FILE = STORAGE_DIR / "videos_index.json"
_INDEX_LOCK = threading.Lock()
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


def _write_index_atomic_unlocked(items: list[dict]) -> None:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(items, ensure_ascii=False, indent=2)
    fd, tmp_name = tempfile.mkstemp(prefix="videos_index_", suffix=".tmp", dir=str(STORAGE_DIR))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, INDEX_FILE)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def _load_index() -> list[dict]:
    with _INDEX_LOCK:
        STORAGE_DIR.mkdir(parents=True, exist_ok=True)
        if not INDEX_FILE.is_file():
            _write_index_atomic_unlocked(DEFAULT_VIDEOS)
            return list(DEFAULT_VIDEOS)
        try:
            data = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list) and data:
                return data
        except Exception:
            pass
        _write_index_atomic_unlocked(DEFAULT_VIDEOS)
        return list(DEFAULT_VIDEOS)


def _save_index(items: list[dict]) -> None:
    with _INDEX_LOCK:
        _write_index_atomic_unlocked(items)


def _get_api_key() -> str:
    return (
        settings.gemini_api_keynghe.strip()
        or settings.gemini_api_key.strip()
        or os.getenv("GEMINI_API_KEY", "").strip()
    )


class VideoNoteSchema(BaseModel):
    word: str
    pinyin: str = ""
    meaning_vi: str = ""


class VideoSegmentSchema(BaseModel):
    index: int
    start_sec: float
    end_sec: float
    speaker: str = ""
    hanzi: str
    pinyin: str
    meaning_vi: str
    highlight: str = ""
    notes: list[VideoNoteSchema] = Field(default_factory=list)


class VideoVocabNoteSchema(BaseModel):
    word: str
    pinyin: str = ""
    meaning_vi: str = ""
    note: str = ""


class VideoAnalysisSchema(BaseModel):
    title_vi: str
    summary_vi: str
    level: str = "HSK 1"
    topic: str = "Giao tiếp"
    category: str = "Tình huống"
    duration_label: str = "1 phút"
    segments: list[VideoSegmentSchema] = Field(default_factory=list)
    vocabulary_notes: list[VideoVocabNoteSchema] = Field(default_factory=list)


def _get_models() -> list[str]:
    candidates = [
        settings.gemini_extraction_modelnghe.strip(),
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-2.5-flash",
        settings.gemini_model.strip(),
        "gemini-3-flash-preview",
    ]
    # Remove retired/404 models like gemini-2.0-flash
    return list(dict.fromkeys(m for m in candidates if m and "2.0-flash" not in m))


def _safe_parse_json(raw: str) -> dict:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (raw or "").strip(), flags=re.DOTALL).strip()
    try:
        return json.loads(cleaned)
    except Exception:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            return json.loads(cleaned[start : end + 1])
        raise


def _upload_video_to_gemini_files(client: genai.Client, file_path: Path, mime_type: str):
    uploaded = client.files.upload(file=str(file_path), config={"mime_type": mime_type})
    deadline = time.monotonic() + 75.0
    while time.monotonic() < deadline:
        info = client.files.get(name=uploaded.name)
        state = getattr(getattr(info, "state", None), "name", None) or str(getattr(info, "state", ""))
        if state.upper() == "ACTIVE":
            return info
        if state.upper() == "FAILED":
            raise RuntimeError("Gemini Files API xử lý tệp video thất bại.")
        time.sleep(1.5)
    raise RuntimeError("Quá thời gian chờ Gemini xử lý tệp video.")


def _analyze_video_with_gemini(
    file_path: Path,
    mime_type: str,
    custom_title: str,
    custom_topic: str,
) -> tuple[dict, str]:
    api_key = _get_api_key()
    if not api_key:
        raise RuntimeError("Chưa cấu hình GEMINI_API_KEY trong backend/.env.")

    prompt = """
Bạn là chuyên gia phiên âm và biên dịch tiếng Trung - Việt (小语 AI).
Hãy NGHE KỸ âm thanh tiếng Trung VÀ ĐỌC KỸ phụ đề chữ Hán trên màn hình (nếu có) xuyên suốt toàn bộ video, sau đó trích xuất chính xác toàn bộ các câu thoại/lời dẫn theo đúng trình tự thời gian từ đầu đến cuối video.

QUY TẮC BẮT BUỘC:
1. BÁM SÁT 100% NỘI DUNG THỰC TẾ TRONG VIDEO: Tuyệt đối KHÔNG bịa câu mẫu không có trong video. Nếu video có phụ đề chữ Hán trên màn hình, đối chiếu cả âm thanh và phụ đề để chép đúng từng chữ Hán (chuyển sang Giản thể chuẩn).
2. TÁCH CÂU NGẮN GỌN, CHÍNH XÁC THỜI GIAN: Mỗi lượt thoại/câu ngắn tách thành 1 segment độc lập với `start_sec` và `end_sec` (tính bằng giây, chính xác theo mốc thời gian thực tế trong video).
3. DỊCH TIẾNG VIỆT TỰ NHIÊN, ĐÚNG NGỮ CẢNH: Dịch sát nghĩa, tự nhiên, đúng văn phong (hài hước / đời thường / hội thoại) của nhân vật trong video, KHÔNG dịch máy rời rạc.
4. PINYIN CHUẨN THANH ĐIỆU: Có đủ dấu thanh điệu (ā á ǎ à...).
5. GHI CHÚ TỪ MỚI: Mỗi segment chọn 1–2 từ khóa quan trọng vào `notes` và tổng hợp 5–10 từ hữu ích nhất toàn video vào `vocabulary_notes`.
""".strip()

    last_error: Exception | None = None
    file_size = file_path.stat().st_size if file_path.is_file() else 0

    with genai.Client(api_key=api_key) as client:
        uploaded_file = None
        media_part = None
        try:
            # Always prefer Files API for videos >= 6 MB (inline base64 exceeds 20 MB limit quickly)
            if file_size >= 6 * 1024 * 1024:
                uploaded_file = _upload_video_to_gemini_files(client, file_path, mime_type)
                media_part = uploaded_file
            else:
                try:
                    uploaded_file = _upload_video_to_gemini_files(client, file_path, mime_type)
                    media_part = uploaded_file
                except Exception:
                    media_part = types.Part.from_bytes(data=file_path.read_bytes(), mime_type=mime_type)

            for model_name in _get_models():
                try:
                    response = client.models.generate_content(
                        model=model_name,
                        contents=[media_part, prompt],
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json",
                            response_schema=VideoAnalysisSchema,
                            temperature=0.2,
                            max_output_tokens=8192,
                        ),
                    )
                    parsed_obj = getattr(response, "parsed", None)
                    if parsed_obj is not None:
                        parsed = parsed_obj.model_dump()
                    else:
                        raw = (getattr(response, "text", None) or "").strip()
                        if not raw:
                            continue
                        parsed = _safe_parse_json(raw)

                    if isinstance(parsed, dict) and isinstance(parsed.get("segments"), list) and parsed["segments"]:
                        record_ai_success("listening", model_name, response)
                        if custom_title.strip():
                            parsed["title_vi"] = custom_title.strip()
                        if custom_topic.strip():
                            parsed["topic"] = custom_topic.strip()
                        return parsed, model_name
                except Exception as err:
                    record_ai_error("listening", model_name, err)
                    last_error = err
                    continue
        finally:
            if uploaded_file is not None:
                try:
                    client.files.delete(name=uploaded_file.name)
                except Exception:
                    pass

    raise RuntimeError(f"AI chưa bóc tách được video ({type(last_error).__name__}: {str(last_error)[:160] if last_error else 'NoModel'}).")


def _normalize_analyzed_payload(analyzed: dict) -> tuple[list[dict], list[dict]]:
    raw_segments = analyzed.get("segments") or []
    normalized_segments = []
    cursor = 0.0
    for idx, seg in enumerate(raw_segments, start=1):
        start_s = float(seg.get("start_sec", cursor) if seg.get("start_sec") is not None else cursor)
        end_s = float(seg.get("end_sec", start_s + 4.0) if seg.get("end_sec") is not None else (start_s + 4.0))
        if end_s <= start_s:
            end_s = start_s + 4.0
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
    return normalized_segments, vocab_notes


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


@router.api_route("/{video_id}/stream", methods=["GET", "HEAD"])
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
    return FileResponse(
        path,
        media_type=media_type,
        headers={
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=3600",
        },
    )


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
    ai_model = ""
    ai_error = ""
    try:
        analyzed, ai_model = _analyze_video_with_gemini(file_path, mime_type, title_vi, topic)
    except Exception as exc:
        ai_source = "fallback"
        ai_error = str(exc)
        analyzed = _fallback_analysis_from_filename(original_name, title_vi, topic)

    normalized_segments, vocab_notes = _normalize_analyzed_payload(analyzed)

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
        "ai_model": ai_model or None,
        "ai_error": ai_error or None,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "segments": normalized_segments,
        "vocabulary_notes": vocab_notes,
    }

    items = _load_index()
    items.insert(0, new_item)
    _save_index(items)
    return new_item


@router.post("/{video_id}/reanalyze")
def reanalyze_video(
    video_id: str,
    current_user: User = Depends(get_current_user),
):
    """Re-run Gemini Files API transcription & Vietnamese translation on an already uploaded video."""
    items = _load_index()
    target = next((v for v in items if v.get("id") == video_id), None)
    if not target or not target.get("stored_filename"):
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp video đã tải lên để phân tích lại.")
    file_path = STORAGE_DIR / target["stored_filename"]
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Tệp video không còn tồn tại trên máy chủ.")

    mime_type = MIME_BY_EXT.get(file_path.suffix.lower(), "video/mp4")
    try:
        analyzed, ai_model = _analyze_video_with_gemini(
            file_path,
            mime_type,
            custom_title=str(target.get("title_vi") or ""),
            custom_topic=str(target.get("topic") or ""),
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    normalized_segments, vocab_notes = _normalize_analyzed_payload(analyzed)
    if not normalized_segments:
        raise HTTPException(status_code=502, detail="AI chưa tách được câu thoại nào từ video này.")

    target["summary_vi"] = str(analyzed.get("summary_vi") or target.get("summary_vi") or "").strip()
    target["level"] = str(analyzed.get("level") or target.get("level") or "HSK 1").strip()
    target["duration_label"] = str(analyzed.get("duration_label") or target.get("duration_label") or "1 phút").strip()
    target["segments"] = normalized_segments
    target["vocabulary_notes"] = vocab_notes
    target["ai_source"] = "gemini"
    target["ai_model"] = ai_model
    target["ai_error"] = None
    _save_index(items)
    return target


@router.put("/{video_id}/segments")
def update_video_segments(
    video_id: str,
    payload: dict,
    current_user: User = Depends(get_current_user),
):
    """Allow user/teacher to fine-tune AI-translated segments, title, or YouTube URL."""
    items = _load_index()
    target = next((v for v in items if v.get("id") == video_id), None)
    if not target:
        target = {
            "id": video_id,
            "title_vi": str(payload.get("title_vi") or "Video bài học HSK 1").strip(),
            "summary_vi": str(payload.get("summary_vi") or "").strip(),
            "level": "HSK 1",
            "topic": "Giáo trình HSK 1",
            "category": "15 Bài cố định",
            "duration_label": "YouTube",
            "stored_filename": None,
            "youtube_url": payload.get("youtube_url"),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "segments": payload.get("segments") or [],
            "vocabulary_notes": payload.get("vocabulary_notes") or [],
        }
        items.append(target)

    if isinstance(payload.get("title_vi"), str) and payload["title_vi"].strip():
        target["title_vi"] = payload["title_vi"].strip()
    if isinstance(payload.get("summary_vi"), str):
        target["summary_vi"] = payload["summary_vi"].strip()
    if isinstance(payload.get("youtube_url"), str):
        target["youtube_url"] = payload["youtube_url"].strip() or None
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
