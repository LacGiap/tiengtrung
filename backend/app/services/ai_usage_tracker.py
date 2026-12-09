"""Lightweight persistent tracker for Gemini API usage, token consumption, and 429 quota alerts.

Stores daily & cumulative counters in backend/storage/ai_usage_stats.json so
administrators can monitor platform AI consumption directly on /admin without
needing external telemetry infrastructure.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any

from app.core.config import settings

STORAGE_FILE = (
    Path(__file__).resolve().parents[2] / "storage" / "ai_usage_stats.json"
)
_LOCK = Lock()

# Default free-tier Flash daily request estimate per key group (for % progress bar)
DEFAULT_DAILY_REQUEST_LIMIT = 1500

KEY_GROUPS: list[dict[str, str]] = [
    {"id": "general", "label": "Trợ giảng AI chung (Tutor)"},
    {"id": "speaking", "label": "Luyện nói AI (Speaking)"},
    {"id": "listening", "label": "Nghe & Video AI (Listening)"},
    {"id": "reading", "label": "Đọc hiểu AI (Reading)"},
    {"id": "writing", "label": "Luyện viết AI (Writing)"},
    {"id": "pdf", "label": "Trích xuất Giáo trình PDF"},
]


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _mask_key(raw: str) -> str:
    cleaned = (raw or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) <= 10:
        return cleaned[:3] + "..."
    return f"{cleaned[:6]}...{cleaned[-4:]}"


def _configured_key_for_group(group: str) -> str:
    mapping = {
        "general": settings.gemini_api_key or os.getenv("GEMINI_API_KEY", ""),
        "speaking": settings.gemini_api_keynoi or settings.gemini_api_key,
        "listening": settings.gemini_api_keynghe or settings.gemini_api_key,
        "reading": settings.gemini_api_keydoc or settings.gemini_api_key,
        "writing": settings.gemini_api_keyviet or settings.gemini_api_key,
        "pdf": settings.gemini_api_keypdf or settings.gemini_api_key,
    }
    return (mapping.get(group) or "").strip()


def _empty_group_record() -> dict[str, Any]:
    return {
        "requests_today": 0,
        "requests_total": 0,
        "prompt_tokens_today": 0,
        "output_tokens_today": 0,
        "total_tokens_today": 0,
        "total_tokens_all_time": 0,
        "errors_429_today": 0,
        "errors_other_today": 0,
        "last_model": "",
        "last_error": "",
        "last_used_at": None,
        "last_status": "idle",
    }


def _load_raw() -> dict[str, Any]:
    today = _today_str()
    if STORAGE_FILE.is_file():
        try:
            data = json.loads(STORAGE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                if data.get("date") != today:
                    # Rollover daily counters while keeping cumulative totals
                    data["date"] = today
                    groups = data.get("groups") or {}
                    for rec in groups.values():
                        if isinstance(rec, dict):
                            rec["requests_today"] = 0
                            rec["prompt_tokens_today"] = 0
                            rec["output_tokens_today"] = 0
                            rec["total_tokens_today"] = 0
                            rec["errors_429_today"] = 0
                            rec["errors_other_today"] = 0
                            rec["last_error"] = ""
                            if rec.get("last_status") == "quota_exceeded":
                                rec["last_status"] = "idle"
                return data
        except Exception:
            pass

    return {
        "date": today,
        "daily_limit_per_key": DEFAULT_DAILY_REQUEST_LIMIT,
        "groups": {g["id"]: _empty_group_record() for g in KEY_GROUPS},
    }


def _save_raw(data: dict[str, Any]) -> None:
    try:
        STORAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
        STORAGE_FILE.write_text(
            json.dumps(data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    except Exception:
        pass


def is_quota_error(exc: Exception) -> bool:
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    text = str(exc).upper()
    return (
        code == 429
        or "429" in text
        or "RESOURCE_EXHAUSTED" in text
        or "QUOTA" in text
        or "RATE LIMIT" in text
    )


def extract_usage_tokens(response: Any) -> tuple[int, int, int]:
    """Return (prompt_tokens, output_tokens, total_tokens) from a Gemini SDK response."""
    meta = getattr(response, "usage_metadata", None)
    if not meta:
        return (0, 0, 0)
    prompt = int(getattr(meta, "prompt_token_count", 0) or 0)
    output = int(getattr(meta, "candidates_token_count", 0) or 0)
    total = int(getattr(meta, "total_token_count", 0) or (prompt + output))
    return (prompt, output, total)


def record_ai_success(
    group: str,
    model: str,
    response: Any = None,
    prompt_tokens: int = 0,
    output_tokens: int = 0,
) -> None:
    if response is not None:
        p, o, t = extract_usage_tokens(response)
    else:
        p, o, t = prompt_tokens, output_tokens, prompt_tokens + output_tokens

    group_key = group if any(g["id"] == group for g in KEY_GROUPS) else "general"

    with _LOCK:
        data = _load_raw()
        groups = data.setdefault("groups", {})
        rec = groups.setdefault(group_key, _empty_group_record())
        rec["requests_today"] = int(rec.get("requests_today", 0)) + 1
        rec["requests_total"] = int(rec.get("requests_total", 0)) + 1
        rec["prompt_tokens_today"] = int(rec.get("prompt_tokens_today", 0)) + p
        rec["output_tokens_today"] = int(rec.get("output_tokens_today", 0)) + o
        rec["total_tokens_today"] = int(rec.get("total_tokens_today", 0)) + t
        rec["total_tokens_all_time"] = int(rec.get("total_tokens_all_time", 0)) + t
        rec["last_model"] = model
        rec["last_error"] = ""
        rec["last_used_at"] = datetime.now(timezone.utc).isoformat()
        rec["last_status"] = "healthy"
        _save_raw(data)


def record_ai_error(group: str, model: str, exc: Exception) -> None:
    group_key = group if any(g["id"] == group for g in KEY_GROUPS) else "general"
    quota_hit = is_quota_error(exc)

    with _LOCK:
        data = _load_raw()
        groups = data.setdefault("groups", {})
        rec = groups.setdefault(group_key, _empty_group_record())
        if quota_hit:
            rec["errors_429_today"] = int(rec.get("errors_429_today", 0)) + 1
            rec["last_status"] = "quota_exceeded"
            rec["last_error"] = "429 RESOURCE_EXHAUSTED (Hết hạn mức gọi API)"
        else:
            rec["errors_other_today"] = int(rec.get("errors_other_today", 0)) + 1
            if rec.get("last_status") != "quota_exceeded":
                rec["last_status"] = "warning"
            rec["last_error"] = f"{type(exc).__name__}: {str(exc)[:140]}"
        rec["last_model"] = model
        rec["last_used_at"] = datetime.now(timezone.utc).isoformat()
        _save_raw(data)


def reset_today_ai_usage() -> dict[str, Any]:
    with _LOCK:
        data = _load_raw()
        for rec in (data.get("groups") or {}).values():
            if isinstance(rec, dict):
                rec["requests_today"] = 0
                rec["prompt_tokens_today"] = 0
                rec["output_tokens_today"] = 0
                rec["total_tokens_today"] = 0
                rec["errors_429_today"] = 0
                rec["errors_other_today"] = 0
                rec["last_error"] = ""
                rec["last_status"] = "idle"
        _save_raw(data)
    return get_ai_usage_snapshot()


def get_ai_usage_snapshot() -> dict[str, Any]:
    with _LOCK:
        data = _load_raw()

    limit_per_key = int(data.get("daily_limit_per_key") or DEFAULT_DAILY_REQUEST_LIMIT)
    raw_groups = data.get("groups") or {}

    items = []
    total_req_today = 0
    total_req_all = 0
    total_tok_today = 0
    total_tok_all = 0
    total_429_today = 0
    configured_count = 0

    for g in KEY_GROUPS:
        gid = g["id"]
        rec = raw_groups.get(gid) or _empty_group_record()
        key_val = _configured_key_for_group(gid)
        is_configured = bool(key_val)
        if is_configured:
            configured_count += 1

        req_today = int(rec.get("requests_today", 0))
        req_total = int(rec.get("requests_total", 0))
        tok_today = int(rec.get("total_tokens_today", 0))
        tok_all = int(rec.get("total_tokens_all_time", 0))
        err_429 = int(rec.get("errors_429_today", 0))

        total_req_today += req_today
        total_req_all += req_total
        total_tok_today += tok_today
        total_tok_all += tok_all
        total_429_today += err_429

        usage_pct = min(100, round((req_today / max(1, limit_per_key)) * 100, 1))
        status_label = rec.get("last_status", "idle")
        if not is_configured:
            status_label = "not_configured"
        elif err_429 > 0 and status_label == "quota_exceeded":
            status_label = "quota_exceeded"
        elif usage_pct >= 80:
            status_label = "warning"
        elif req_today > 0 and status_label == "idle":
            status_label = "healthy"

        items.append(
            {
                "id": gid,
                "label": g["label"],
                "configured": is_configured,
                "key_preview": _mask_key(key_val),
                "requests_today": req_today,
                "requests_total": req_total,
                "prompt_tokens_today": int(rec.get("prompt_tokens_today", 0)),
                "output_tokens_today": int(rec.get("output_tokens_today", 0)),
                "total_tokens_today": tok_today,
                "total_tokens_all_time": tok_all,
                "errors_429_today": err_429,
                "errors_other_today": int(rec.get("errors_other_today", 0)),
                "usage_percent": usage_pct,
                "daily_limit_estimate": limit_per_key,
                "last_model": rec.get("last_model") or "",
                "last_error": rec.get("last_error") or "",
                "last_used_at": rec.get("last_used_at"),
                "status": status_label,
            }
        )

    overall_status = "healthy"
    if configured_count == 0:
        overall_status = "not_configured"
    elif any(i["status"] == "quota_exceeded" for i in items):
        overall_status = "quota_exceeded"
    elif any(i["status"] == "warning" for i in items):
        overall_status = "warning"

    return {
        "date": data.get("date") or _today_str(),
        "overall_status": overall_status,
        "configured_groups": configured_count,
        "requests_today": total_req_today,
        "requests_total": total_req_all,
        "tokens_today": total_tok_today,
        "tokens_all_time": total_tok_all,
        "errors_429_today": total_429_today,
        "daily_limit_per_key": limit_per_key,
        "groups": items,
    }
