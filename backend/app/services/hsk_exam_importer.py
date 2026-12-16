"""Automatic Hanban HSK Exam PDF + MP3 + Answer Key + Transcript importer for Teachers.

Combines deterministic PyMuPDF visual-row image extraction and answer-key regex
with optional Gemini Vision OCR for CJK pages that lack Unicode CMaps.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pymupdf
from google import genai
from google.genai import types

from app.core.config import settings

EXAMS_STORAGE_ROOT = Path(__file__).resolve().parents[2] / "storage" / "exams"


def sanitize_exam_code(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_-]+", "_", (raw or "").strip()).strip("_")
    return (cleaned or "HSK_EXAM").upper()[:64]


def parse_answer_key_text(text: str) -> dict[int, str]:
    """Extract question -> answer mapping (√, ×, A..F) from Answer PDF text."""
    normalized = (
        (text or "")
        .replace("✓", "√")
        .replace("✔", "√")
        .replace("✕", "×")
        .replace("✖", "×")
        .replace("✗", "×")
    )
    answers: dict[int, str] = {}
    for match in re.finditer(r"(?<!\d)(\d{1,3})\s*[．.、:：\s]\s*([√×A-Fa-fXx])(?!\w)", normalized):
        q_num = int(match.group(1))
        ans = match.group(2).upper()
        if ans == "X":
            ans = "×"
        if 1 <= q_num <= 150:
            answers[q_num] = ans
    return answers


def parse_answer_pdf_bytes(pdf_bytes: bytes) -> dict[int, str]:
    answers: dict[int, str] = {}
    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
        full_text = "\n".join(page.get_text("text") for page in doc)
        answers.update(parse_answer_key_text(full_text))
    return answers


def _sort_page_images(page: pymupdf.Page, row_tol: float = 48.0) -> list[dict[str, Any]]:
    infos = page.get_image_info(xrefs=True)
    items = []
    for inf in infos:
        if not inf.get("xref"):
            continue
        x0, y0, x1, y1 = inf["bbox"]
        if (x1 - x0) < 24 or (y1 - y0) < 24:
            continue
        items.append(
            {
                "xref": inf["xref"],
                "cx": (x0 + x1) / 2.0,
                "cy": (y0 + y1) / 2.0,
                "bbox": inf["bbox"],
            }
        )
    items.sort(key=lambda it: it["cy"])
    rows: list[dict[str, Any]] = []
    for it in items:
        if not rows or abs(it["cy"] - rows[-1]["cy_mean"]) > row_tol:
            rows.append({"cy_mean": it["cy"], "items": [it]})
        else:
            rows[-1]["items"].append(it)
            rows[-1]["cy_mean"] = sum(x["cy"] for x in rows[-1]["items"]) / len(rows[-1]["items"])
    ordered: list[dict[str, Any]] = []
    for row in rows:
        row["items"].sort(key=lambda it: it["cx"])
        ordered.extend(row["items"])
    return ordered


def _save_extracted_image(doc: pymupdf.Document, xref: int, img_dir: Path, stem: str, code: str) -> str:
    extracted = doc.extract_image(xref)
    ext = extracted.get("ext", "png")
    fname = f"{stem}.{ext}"
    (img_dir / fname).write_bytes(extracted["image"])
    return f"/exams/media/{code}/images/{fname}"


def _try_gemini_enrich_exam(
    exam_doc: pymupdf.Document,
    transcript_bytes: bytes | None,
    answer_bytes: bytes | None,
    level: str,
) -> dict[str, Any] | None:
    """Use Gemini Multimodal on rendered PDF pages to extract text/transcripts/answers."""
    api_key = (settings.gemini_api_keypdf or settings.gemini_api_key or "").strip()
    if not api_key:
        return None

    model = os.getenv("GEMINI_EXTRACTION_MODEL", "").strip() or settings.gemini_model or "gemini-2.5-flash"
    parts: list[types.Part] = []

    prompt = (
        f"Bạn là bộ trích xuất đề thi {level} tiếng Trung chuẩn xác. "
        "Từ các trang ảnh đề thi (và trang lời nghe / đáp án nếu có), hãy trích xuất dữ liệu các câu hỏi "
        "dưới dạng JSON duy nhất theo schema:\n"
        "{\n"
        '  "answers": {"1": "×", "6": "A"},\n'
        '  "shared_text_banks": {\n'
        '    "read_p3": [{"label": "A", "hanzi": "...", "pinyin": "...", "meaning_vi": "..."}],\n'
        '    "read_p4": [{"label": "A", "hanzi": "...", "pinyin": "...", "meaning_vi": "..."}]\n'
        "  },\n"
        '  "questions": {\n'
        '    "1": {"transcript_hanzi": "...", "transcript_pinyin": "...", "explanation_vi": "..."},\n'
        '    "16": {"options": [{"label": "A", "hanzi": "...", "pinyin": "..."}], "transcript_hanzi": "...", "transcript_pinyin": "...", "explanation_vi": "..."},\n'
        '    "21": {"prompt_hanzi": "...", "prompt_pinyin": "...", "explanation_vi": "..."}\n'
        "  }\n"
        "}\n"
        "Giữ nguyên dấu thanh Pinyin và chữ Hán giản thể in trên trang. Giải thích ngắn gọn bằng tiếng Việt."
    )
    parts.append(types.Part.from_text(text=prompt))

    # Render non-blank exam pages (up to 12 pages) at compact DPI so payload stays fast
    rendered = 0
    for idx in range(len(exam_doc)):
        if idx == 1 and len(exam_doc) >= 10:
            continue  # Skip blank inside cover
        pix = exam_doc[idx].get_pixmap(dpi=130)
        parts.append(types.Part.from_bytes(data=pix.tobytes("jpeg"), mime_type="image/jpeg"))
        rendered += 1
        if rendered >= 12:
            break

    if transcript_bytes:
        try:
            with pymupdf.open(stream=transcript_bytes, filetype="pdf") as tdoc:
                for idx in range(min(len(tdoc), 5)):
                    pix = tdoc[idx].get_pixmap(dpi=130)
                    parts.append(types.Part.from_bytes(data=pix.tobytes("jpeg"), mime_type="image/jpeg"))
        except Exception:
            pass

    if answer_bytes:
        try:
            with pymupdf.open(stream=answer_bytes, filetype="pdf") as adoc:
                pix = adoc[0].get_pixmap(dpi=130)
                parts.append(types.Part.from_bytes(data=pix.tobytes("jpeg"), mime_type="image/jpeg"))
        except Exception:
            pass

    try:
        with genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=90_000, retry_options=types.HttpRetryOptions(attempts=1)),
        ) as client:
            resp = client.models.generate_content(
                model=model,
                contents=parts,
                config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0),
            )
        raw = (resp.text or "").strip()
        if not raw:
            return None
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except Exception as exc:
        print(f"[HSKExamImporter] Gemini OCR skipped/fallback: {type(exc).__name__}: {exc}", flush=True)
        return None


def import_hanban_exam_package(
    *,
    code: str,
    level: str,
    exam_pdf_bytes: bytes,
    answer_pdf_bytes: bytes | None = None,
    transcript_pdf_bytes: bytes | None = None,
) -> dict[str, Any]:
    """Parse an uploaded Hanban HSK exam PDF package into structured payload `{shared_banks, questions, warnings}`."""
    clean_code = sanitize_exam_code(code)
    exam_dir = EXAMS_STORAGE_ROOT / clean_code
    img_dir = exam_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    (exam_dir / "source_exam.pdf").write_bytes(exam_pdf_bytes)

    answers: dict[int, str] = {}
    if answer_pdf_bytes:
        (exam_dir / "source_answers.pdf").write_bytes(answer_pdf_bytes)
        try:
            answers.update(parse_answer_pdf_bytes(answer_pdf_bytes))
        except Exception:
            pass
    if transcript_pdf_bytes:
        (exam_dir / "source_transcript.pdf").write_bytes(transcript_pdf_bytes)

    warnings: list[str] = []
    shared_banks: dict[str, list[dict[str, Any]]] = {}
    questions: list[dict[str, Any]] = []

    tf_opts = [
        {"label": "√", "hanzi": "√ Đúng", "pinyin": "duì"},
        {"label": "×", "hanzi": "× Sai", "pinyin": "cuò"},
    ]

    with pymupdf.open(stream=exam_pdf_bytes, filetype="pdf") as doc:
        page_img_lists: list[tuple[int, list[dict[str, Any]]]] = []
        for pno in range(len(doc)):
            imgs = _sort_page_images(doc[pno])
            if imgs:
                page_img_lists.append((pno, imgs))

        ai_data = _try_gemini_enrich_exam(doc, transcript_pdf_bytes, answer_pdf_bytes, level)
        if ai_data and isinstance(ai_data.get("answers"), dict):
            for k, v in ai_data["answers"].items():
                if str(k).isdigit() and int(k) not in answers and isinstance(v, str):
                    val = v.strip().upper().replace("✓", "√").replace("X", "×")
                    answers[int(k)] = val

        counts = [len(imgs) for _, imgs in page_img_lists]
        # Standard Hanban HSK 1 40-question visual layout: [7, 12, 6, 6, 7, 6] (or without examples [5, 9, 6, 6, 5, 6])
        is_standard_hsk1_visual = counts in ([7, 12, 6, 6, 7, 6], [5, 9, 6, 6, 5, 6])

        if is_standard_hsk1_visual:
            p_l1 = page_img_lists[0][1]
            offset_l1 = 2 if len(p_l1) == 7 else 0
            q_imgs: dict[str, str] = {}
            for idx, qno in enumerate(range(1, 6), start=offset_l1):
                q_imgs[f"q{qno:02d}"] = _save_extracted_image(doc, p_l1[idx]["xref"], img_dir, f"q{qno:02d}", clean_code)

            p_l2a = page_img_lists[1][1]
            offset_l2 = 1 if len(p_l2a) == 12 else 0
            for r_idx, qno in enumerate([6, 7, 8], start=offset_l2):
                for c_idx, opt in enumerate(["A", "B", "C"]):
                    q_imgs[f"q{qno:02d}_{opt}"] = _save_extracted_image(
                        doc, p_l2a[r_idx * 3 + c_idx]["xref"], img_dir, f"q{qno:02d}_{opt}", clean_code
                    )

            p_l2b = page_img_lists[2][1]
            for r_idx, qno in enumerate([9, 10]):
                for c_idx, opt in enumerate(["A", "B", "C"]):
                    q_imgs[f"q{qno:02d}_{opt}"] = _save_extracted_image(
                        doc, p_l2b[r_idx * 3 + c_idx]["xref"], img_dir, f"q{qno:02d}_{opt}", clean_code
                    )

            p_l3 = page_img_lists[3][1]
            shared_banks["listen_p3"] = [
                {
                    "label": opt,
                    "image_url": _save_extracted_image(doc, p_l3[idx]["xref"], img_dir, f"listen_p3_{opt}", clean_code),
                }
                for idx, opt in enumerate(["A", "B", "C", "D", "E", "F"])
            ]

            p_r1 = page_img_lists[4][1]
            offset_r1 = 2 if len(p_r1) == 7 else 0
            for idx, qno in enumerate(range(21, 26), start=offset_r1):
                q_imgs[f"q{qno:02d}"] = _save_extracted_image(doc, p_r1[idx]["xref"], img_dir, f"q{qno:02d}", clean_code)

            p_r2 = page_img_lists[5][1]
            shared_banks["read_p2"] = [
                {
                    "label": opt,
                    "image_url": _save_extracted_image(doc, p_r2[idx]["xref"], img_dir, f"read_p2_{opt}", clean_code),
                }
                for idx, opt in enumerate(["A", "B", "C", "D", "E", "F"])
            ]

            ai_banks = (ai_data or {}).get("shared_text_banks") or {}
            shared_banks["read_p3"] = ai_banks.get("read_p3") or [
                {"label": opt, "hanzi": f"Đáp án {opt}", "pinyin": ""} for opt in ["A", "B", "C", "D", "E", "F"]
            ]
            shared_banks["read_p4"] = ai_banks.get("read_p4") or [
                {"label": opt, "hanzi": f"Từ {opt}", "pinyin": ""} for opt in ["A", "B", "C", "D", "E", "F"]
            ]

            ai_q_map: dict[str, dict] = (ai_data or {}).get("questions") or {}

            for qno in range(1, 41):
                ai_q = ai_q_map.get(str(qno)) or {}
                if 1 <= qno <= 5:
                    q = {
                        "number": qno,
                        "section": "listening",
                        "part": 1,
                        "part_title": "Phần 1 · Nghe cụm từ và phán đoán tranh Đúng (√) hay Sai (×)",
                        "kind": "tf_image",
                        "image_url": q_imgs.get(f"q{qno:02d}"),
                        "options": tf_opts,
                        "correct_answer": answers.get(qno, "√"),
                    }
                elif 6 <= qno <= 10:
                    q = {
                        "number": qno,
                        "section": "listening",
                        "part": 2,
                        "part_title": "Phần 2 · Nghe câu và chọn bức tranh phù hợp nhất (A, B hoặc C)",
                        "kind": "choice_image_3",
                        "options": [
                            {"label": opt, "image_url": q_imgs.get(f"q{qno:02d}_{opt}")}
                            for opt in ["A", "B", "C"]
                        ],
                        "correct_answer": answers.get(qno, "A"),
                    }
                elif 11 <= qno <= 15:
                    q = {
                        "number": qno,
                        "section": "listening",
                        "part": 3,
                        "part_title": "Phần 3 · Nghe hội thoại ngắn và chọn bức tranh tương ứng (A – F)",
                        "kind": "match_bank_image",
                        "bank_key": "listen_p3",
                        "options": [{"label": opt} for opt in ["A", "B", "C", "D", "E", "F"]],
                        "correct_answer": answers.get(qno, "A"),
                    }
                elif 16 <= qno <= 20:
                    q = {
                        "number": qno,
                        "section": "listening",
                        "part": 4,
                        "part_title": "Phần 4 · Nghe câu và câu hỏi, chọn đáp án đúng (A, B hoặc C)",
                        "kind": "choice_text",
                        "options": ai_q.get("options")
                        or [{"label": opt, "hanzi": f"Lựa chọn {opt}", "pinyin": ""} for opt in ["A", "B", "C"]],
                        "correct_answer": answers.get(qno, "A"),
                    }
                elif 21 <= qno <= 25:
                    q = {
                        "number": qno,
                        "section": "reading",
                        "part": 1,
                        "part_title": "Phần 1 · Xem tranh và từ vựng, chọn Đúng (√) hoặc Sai (×)",
                        "kind": "tf_image_word",
                        "image_url": q_imgs.get(f"q{qno:02d}"),
                        "prompt_hanzi": ai_q.get("prompt_hanzi") or "",
                        "prompt_pinyin": ai_q.get("prompt_pinyin") or "",
                        "options": tf_opts,
                        "correct_answer": answers.get(qno, "√"),
                    }
                elif 26 <= qno <= 30:
                    q = {
                        "number": qno,
                        "section": "reading",
                        "part": 2,
                        "part_title": "Phần 2 · Đọc câu và chọn bức tranh tương ứng (A – F)",
                        "kind": "match_bank_image",
                        "bank_key": "read_p2",
                        "prompt_hanzi": ai_q.get("prompt_hanzi") or f"Câu {qno}",
                        "prompt_pinyin": ai_q.get("prompt_pinyin") or "",
                        "options": [{"label": opt} for opt in ["A", "B", "C", "D", "E", "F"]],
                        "correct_answer": answers.get(qno, "A"),
                    }
                elif 31 <= qno <= 35:
                    q = {
                        "number": qno,
                        "section": "reading",
                        "part": 3,
                        "part_title": "Phần 3 · Đọc câu hỏi và chọn câu trả lời phù hợp (A – F)",
                        "kind": "match_bank_sentence",
                        "bank_key": "read_p3",
                        "prompt_hanzi": ai_q.get("prompt_hanzi") or f"Câu hỏi {qno}",
                        "prompt_pinyin": ai_q.get("prompt_pinyin") or "",
                        "options": [{"label": opt} for opt in ["A", "B", "C", "D", "E", "F"]],
                        "correct_answer": answers.get(qno, "A"),
                    }
                else:
                    q = {
                        "number": qno,
                        "section": "reading",
                        "part": 4,
                        "part_title": "Phần 4 · Chọn từ thích hợp điền vào chỗ trống (A – F)",
                        "kind": "fill_bank_word",
                        "bank_key": "read_p4",
                        "prompt_hanzi": ai_q.get("prompt_hanzi") or f"Câu {qno}: （   ）",
                        "prompt_pinyin": ai_q.get("prompt_pinyin") or "",
                        "options": [{"label": opt} for opt in ["A", "B", "C", "D", "E", "F"]],
                        "correct_answer": answers.get(qno, "A"),
                    }

                q["transcript_hanzi"] = ai_q.get("transcript_hanzi") or ""
                q["transcript_pinyin"] = ai_q.get("transcript_pinyin") or ""
                q["explanation_vi"] = ai_q.get("explanation_vi") or ""
                q["vocab_notes"] = ai_q.get("vocab_notes") or []
                questions.append(q)

            if not ai_data:
                warnings.append(
                    "Đã tách tự động toàn bộ 37 ảnh minh họa và đáp án. Hãy kiểm tra/bổ sung chữ Hán ở Phần Nghe 4 & Đọc trước khi xuất bản."
                )
        else:
            # Generic multi-level HSK PDF fallback: extract all embedded images + AI questions
            extracted_urls: list[str] = []
            seq = 1
            for _, imgs in page_img_lists:
                for inf in imgs:
                    extracted_urls.append(
                        _save_extracted_image(doc, inf["xref"], img_dir, f"asset_{seq:02d}", clean_code)
                    )
                    seq += 1

            ai_q_map = (ai_data or {}).get("questions") or {}
            q_numbers = sorted(
                {int(k) for k in ai_q_map.keys() if str(k).isdigit()} | set(answers.keys())
            ) or list(range(1, 21))

            half = max(1, len(q_numbers) // 2)
            for idx, qno in enumerate(q_numbers):
                ai_q = ai_q_map.get(str(qno)) or {}
                sec = "listening" if idx < half else "reading"
                img_url = extracted_urls[idx] if idx < len(extracted_urls) else None
                opts = ai_q.get("options") or [
                    {"label": "A", "hanzi": "Đáp án A", "pinyin": ""},
                    {"label": "B", "hanzi": "Đáp án B", "pinyin": ""},
                    {"label": "C", "hanzi": "Đáp án C", "pinyin": ""},
                ]
                questions.append(
                    {
                        "number": qno,
                        "section": sec,
                        "part": 1,
                        "part_title": "Phần Nghe hiểu" if sec == "listening" else "Phần Đọc hiểu",
                        "kind": "choice_text",
                        "image_url": img_url,
                        "prompt_hanzi": ai_q.get("prompt_hanzi") or f"Câu {qno}",
                        "prompt_pinyin": ai_q.get("prompt_pinyin") or "",
                        "options": opts,
                        "correct_answer": answers.get(qno, opts[0]["label"]),
                        "transcript_hanzi": ai_q.get("transcript_hanzi") or "",
                        "transcript_pinyin": ai_q.get("transcript_pinyin") or "",
                        "explanation_vi": ai_q.get("explanation_vi") or "",
                        "vocab_notes": ai_q.get("vocab_notes") or [],
                    }
                )
            warnings.append(
                f"Đã trích xuất {len(questions)} câu hỏi và {len(extracted_urls)} hình minh họa. Vui lòng rà soát trước khi xuất bản."
            )

    return {
        "shared_banks": shared_banks,
        "questions": questions,
        "warnings": warnings,
        "answers_found": len(answers),
    }
