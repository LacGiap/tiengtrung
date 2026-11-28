"""V14: one lesson-text list for legacy SmartPDF dialogues and readings.

Does not invent content or change source records. Merges only textually identical
passages; uncertain passages are kept so a Teacher can review them.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any


def _compact(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return "".join(ch for ch in value if not ch.isspace() and not unicodedata.category(ch).startswith("P"))


def _content_key(item: dict) -> str:
    """Compare words actually said, not generic titles like 'Bài khóa 2'."""
    lines = item.get("lines") or []
    if not isinstance(lines, list):
        return ""
    return "".join(_compact(line.get("hanzi")) for line in lines if isinstance(line, dict))


def _quality(item: dict) -> int:
    lines = item.get("lines") or []
    valid = [line for line in lines if isinstance(line, dict)]
    if not valid:
        return 0
    complete = sum(all(line.get(key) for key in ("hanzi", "pinyin", "meaning_vi")) for line in valid)
    speakers = sum(bool(line.get("speaker")) for line in valid)
    # Prefer complete translations over longer but unfinished transcripts.
    return int(1000 * complete / len(valid)) + speakers * 2 + len(valid)


def merge_lesson_texts(items: list[dict]) -> tuple[list[dict], list[str]]:
    """Stable, conservative dedup. Existing input dicts are never mutated.

    Independent passages are ALWAYS retained, even if they have the same title.
    Two copies must share actual Hanzi text to be merged. Short repeated phrases
    on separate pages are not considered duplicates without same source page.
    """
    unique: list[dict] = []
    seen: dict[tuple[str, int | None], int] = {}
    notes: list[str] = []
    for raw in items:
        item = dict(raw)
        key = _content_key(item)
        page = item.get("source_pdf_page")
        source_page = page if isinstance(page, int) else None
        identity = (key, None if len(key) >= 8 else source_page)
        if not key or identity not in seen:
            if key:
                seen[identity] = len(unique)
            unique.append(item)
            continue
        pos = seen[identity]
        old = unique[pos]
        pages = sorted(set([p for p in (old.get("source_pdf_page"), source_page) if isinstance(p, int)]
                           + [p for p in old.get("source_pdf_pages", []) if isinstance(p, int)]))
        better = item if _quality(item) > _quality(old) else old
        merged = dict(better)
        if pages:
            merged["source_pdf_pages"] = pages
        unique[pos] = merged
        notes.append(f"Bài khóa trùng nội dung chữ Hán ở trang {page}; chỉ giữ một bản khi xem trước/áp dụng. Teacher cần đối chiếu PDF.")
    return unique, notes
