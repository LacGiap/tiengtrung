"""Live vocabulary dictionary & HSK deck catalog backed by PostgreSQL (with synced JSON fallback)."""
from __future__ import annotations

import json
import unicodedata
from pathlib import Path
from typing import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.lesson import Lesson
from app.models.vocabulary import Vocabulary


def fold(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", (value or "").casefold().replace("đ", "d"))
    return "".join(c for c in decomposed if not unicodedata.combining(c)).strip()


def _build_catalog(words: Iterable[dict]) -> dict[tuple[tuple[str, str, str], str], dict]:
    catalog: dict[tuple[tuple[str, str, str], str], dict] = {}
    for word in words:
        hanzi = (word.get("hanzi") or "").strip()
        pinyin = (word.get("pinyin") or "").strip()
        meaning_vi = (word.get("meaning_vi") or "").strip()
        word_type = (word.get("word_type") or "").strip()
        if not hanzi:
            continue
        example = word.get("example") or " · ".join(
            str(word[k]).strip()
            for k in ("example_hanzi", "example_pinyin", "example_meaning_vi")
            if word.get(k)
        )
        card = {
            "hanzi": hanzi,
            "pinyin": pinyin,
            "meaning_vi": meaning_vi,
            "word_type": word_type,
            "example": example,
        }
        if word.get("level"):
            card["level"] = word["level"]
        if word.get("lesson_number"):
            card["lesson_number"] = word["lesson_number"]
        fields = (hanzi, fold(pinyin).replace(" ", ""), fold(meaning_vi))
        catalog.setdefault((fields, word_type), card)
    return catalog


def _json_fallback_words(level_filter: str | None = None) -> list[dict]:
    data_dir = Path(__file__).resolve().parents[2] / "data"
    files = []
    lf = (level_filter or "").upper()
    if lf in ("", "ALL", "HSK1"):
        files.append(("HSK1", data_dir / "hsk1_lessons.json"))
    if lf in ("", "ALL", "HSK2"):
        files.append(("HSK2", data_dir / "hsk2_lessons.json"))
    words: list[dict] = []
    for lvl, path in files:
        if not path.is_file():
            continue
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            for lesson in payload.get("lessons") or []:
                lnum = lesson.get("lesson_number")
                for w in lesson.get("vocabularies") or []:
                    words.append({**w, "level": lvl, "lesson_number": lnum})
        except Exception:
            continue
    return words


def entries(db: Session | None = None, level: str | None = None) -> dict[tuple[tuple[str, str, str], str], dict]:
    """Return deduplicated vocabulary cards from live PostgreSQL HSK courses (fallback to synced JSON)."""
    if db is not None:
        stmt = (
            select(Vocabulary, Lesson.lesson_number, Course.level, Course.code)
            .join(Lesson, Vocabulary.lesson_id == Lesson.id)
            .join(Course, Lesson.course_id == Course.id)
            .where(Course.is_active.is_(True), Lesson.is_published.is_(True))
            .order_by(Course.id.asc(), Lesson.lesson_number.asc(), Vocabulary.order_index.asc())
        )
        lvl = (level or "").upper().strip()
        if lvl and lvl != "ALL":
            stmt = stmt.where((Course.level == lvl) | (Course.code.like(f"{lvl}%")))
        else:
            stmt = stmt.where(Course.code.like("HSK%") | Course.level.like("HSK%"))

        rows = db.execute(stmt).all()
        if rows:
            words = [
                {
                    "hanzi": v.hanzi,
                    "pinyin": v.pinyin,
                    "meaning_vi": v.meaning_vi,
                    "word_type": v.word_type or "",
                    "example_hanzi": v.example_hanzi or "",
                    "example_pinyin": v.example_pinyin or "",
                    "example_meaning_vi": v.example_meaning_vi or "",
                    "level": c_level,
                    "lesson_number": l_num,
                }
                for v, l_num, c_level, _ in rows
            ]
            return _build_catalog(words)

    return _build_catalog(_json_fallback_words(level))


def search(query: str, db: Session | None = None, level: str | None = None) -> list[dict]:
    needle = fold(query)
    if not needle:
        return []
    matches = []
    for (fields, _), card in entries(db=db, level=level).items():
        scores = []
        for index, field in enumerate(fields):
            term = needle.replace(" ", "") if index == 1 else needle
            if term and term in field:
                scores.append(0 if term == field else 1 if field.startswith(term) else 2)
        if scores:
            matches.append((min(scores), card))
    return [card for _, card in sorted(matches, key=lambda pair: pair[0])[:25]]
