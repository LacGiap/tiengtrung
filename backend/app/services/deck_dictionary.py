import json
import unicodedata
from functools import lru_cache
from pathlib import Path


def fold(value):
    decomposed = unicodedata.normalize("NFD", value.casefold().replace("đ", "d"))
    return "".join(c for c in decomposed if not unicodedata.combining(c)).strip()


@lru_cache(maxsize=1)
def entries():
    source = Path(__file__).resolve().parents[2] / "data" / "hsk1_lessons.json"
    lessons = json.loads(source.read_text(encoding="utf-8"))["lessons"]
    words = [word for lesson in lessons for word in lesson["vocabularies"]]
    words.extend([
        dict(hanzi="你好", pinyin="nǐ hǎo", meaning_vi="xin chào", word_type="cụm chào hỏi",
             example_hanzi="老师，你好！", example_meaning_vi="Em chào thầy cô!"),
        dict(hanzi="学习", pinyin="xuéxí", meaning_vi="học tập", word_type="động từ",
             example_hanzi="我学习中文。", example_meaning_vi="Tôi học tiếng Trung."),
    ])
    catalog = {}
    for word in words:
        card = {key: word[key] for key in ("hanzi", "pinyin", "meaning_vi", "word_type")}
        card["example"] = " · ".join(word[k] for k in ("example_hanzi", "example_pinyin", "example_meaning_vi") if word.get(k))
        fields = (card["hanzi"], fold(card["pinyin"]).replace(" ", ""), fold(card["meaning_vi"]))
        catalog.setdefault((fields, card["word_type"]), card)
    return catalog


def search(query):
    needle = fold(query)
    if not needle:
        return []
    matches = []
    for (fields, _), card in entries().items():
        scores = []
        for index, field in enumerate(fields):
            term = needle.replace(" ", "") if index == 1 else needle
            if term in field:
                scores.append(0 if term == field else 1 if field.startswith(term) else 2)
        if scores:
            matches.append((min(scores), card))
    return [card for _, card in sorted(matches, key=lambda pair: pair[0])[:20]]
