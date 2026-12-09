"""Validation, normalization, and grading for diverse textbook exercise types."""
from __future__ import annotations

import json
import re
from fastapi import HTTPException, status

ALLOWED_EXERCISE_TYPES = (
    "multiple_choice",
    "true_false",
    "fill_blank",
    "reorder",
    "matching",
)

TF_TRUE_LABEL = "Đúng (✓)"
TF_FALSE_LABEL = "Sai (✗)"

_PUNCT_RE = re.compile(r"[\s，。！？、,.!?;；:：\"'“”‘’（）()·\-—_]+")


def _norm_text(value: str | None) -> str:
    return (value or "").strip()


def _norm_sentence(value: str | None) -> str:
    return _PUNCT_RE.sub("", (value or "").strip()).lower()


def _norm_tf(value: str | None) -> str | None:
    raw = _norm_text(value).lower()
    if raw in {"đúng (✓)", "đúng", "dung", "true", "t", "✓", "√", "对", "正确", "yes", "1"}:
        return TF_TRUE_LABEL
    if raw in {"sai (✗)", "sai", "false", "f", "✗", "×", "x", "错", "错误", "no", "0"}:
        return TF_FALSE_LABEL
    return None


def parse_matching_pairs_from_options(options: list[str]) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    for raw in options:
        text = raw.strip()
        if "|||" in text:
            left, right = text.split("|||", 1)
        elif "=>" in text:
            left, right = text.split("=>", 1)
        elif "::" in text:
            left, right = text.split("::", 1)
        else:
            continue
        left, right = left.strip(), right.strip()
        if left and right:
            pairs.append((left, right))
    return pairs


def format_canonical_matching_answer(pairs: list[tuple[str, str]]) -> str:
    return " | ".join(f"{left}=>{right}" for left, right in pairs)


def parse_matching_answer(answer: str | None) -> dict[str, str]:
    raw = _norm_text(answer)
    if not raw:
        return {}
    if raw.startswith("{"):
        try:
            obj = json.loads(raw)
            if isinstance(obj, dict):
                return {_norm_sentence(str(k)): _norm_sentence(str(v)) for k, v in obj.items() if str(k).strip()}
        except Exception:
            pass
    mapping: dict[str, str] = {}
    for chunk in raw.split("|"):
        part = chunk.strip()
        if "=>" in part:
            left, right = part.split("=>", 1)
        elif "|||" in part:
            left, right = part.split("|||", 1)
        else:
            continue
        lk, rk = _norm_sentence(left), _norm_sentence(right)
        if lk and rk:
            mapping[lk] = rk
    return mapping


def normalize_and_validate_exercise(
    exercise_type: str,
    question: str,
    options: list[str],
    correct_answer: str,
) -> tuple[str, list[str], str]:
    """Validate and normalize an exercise across all 5 supported HSK textbook formats."""
    etype = _norm_text(exercise_type).lower() or "multiple_choice"
    if etype not in ALLOWED_EXERCISE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Loại bài tập '{etype}' không hợp lệ. Hỗ trợ: {', '.join(ALLOWED_EXERCISE_TYPES)}.",
        )

    cleaned_question = _norm_text(question)
    if not cleaned_question:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nội dung câu hỏi không được để trống.")

    cleaned_options = [opt.strip() for opt in (options or []) if isinstance(opt, str) and opt.strip()]
    cleaned_answer = _norm_text(correct_answer)

    if etype == "true_false":
        tf_ans = _norm_tf(cleaned_answer)
        if tf_ans is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Câu hỏi Đúng/Sai cần đáp án là 'Đúng (✓)' hoặc 'Sai (✗)'.",
            )
        return etype, [TF_TRUE_LABEL, TF_FALSE_LABEL], tf_ans

    if etype == "reorder":
        if len(cleaned_options) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Bài sắp xếp câu cần ít nhất 2 thẻ từ.",
            )
        if not cleaned_answer:
            cleaned_answer = " ".join(cleaned_options)
        return etype, cleaned_options, cleaned_answer

    if etype == "matching":
        pairs = parse_matching_pairs_from_options(cleaned_options)
        if len(pairs) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Bài ghép cặp cần ít nhất 2 cặp theo định dạng 'Vế trái ||| Vế phải'.",
            )
        lefts = [_norm_sentence(l) for l, _ in pairs]
        if len(set(lefts)) != len(lefts):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Các mục bên trái trong bài ghép cặp không được trùng nhau.",
            )
        norm_options = [f"{l} ||| {r}" for l, r in pairs]
        canonical_answer = format_canonical_matching_answer(pairs)
        return etype, norm_options, canonical_answer

    # multiple_choice & fill_blank
    if len(cleaned_options) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Câu hỏi phải có ít nhất 2 đáp án / lựa chọn.",
        )

    deduped_lower = [opt.lower() for opt in cleaned_options]
    if len(set(deduped_lower)) != len(deduped_lower):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Các lựa chọn không được trùng nhau.",
        )

    # Match correct_answer against options (case-insensitive fallback to exact option casing)
    matched = next((opt for opt in cleaned_options if opt == cleaned_answer), None)
    if matched is None:
        matched = next((opt for opt in cleaned_options if opt.lower() == cleaned_answer.lower()), None)
    if matched is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Đáp án đúng phải nằm trong danh sách lựa chọn.",
        )

    return etype, cleaned_options, matched


def grade_exercise_answer(
    exercise_type: str,
    user_answer: str | None,
    correct_answer: str,
    options: list[str] | None = None,
) -> bool:
    etype = _norm_text(exercise_type).lower() or "multiple_choice"

    if etype == "true_false":
        u = _norm_tf(user_answer)
        c = _norm_tf(correct_answer)
        if u is not None and c is not None:
            return u == c
        return _norm_text(user_answer).lower() == _norm_text(correct_answer).lower()

    if etype == "reorder":
        u = _norm_sentence(user_answer)
        c = _norm_sentence(correct_answer)
        return bool(u) and u == c

    if etype == "matching":
        expected_map = parse_matching_answer(correct_answer)
        if not expected_map and options:
            pairs = parse_matching_pairs_from_options(options)
            expected_map = {_norm_sentence(l): _norm_sentence(r) for l, r in pairs}
        user_map = parse_matching_answer(user_answer)
        return bool(expected_map) and user_map == expected_map

    # multiple_choice & fill_blank
    u = _norm_text(user_answer)
    c = _norm_text(correct_answer)
    if u == c:
        return True
    if etype == "fill_blank":
        return _norm_sentence(u) == _norm_sentence(c)
    return u.lower() == c.lower()
