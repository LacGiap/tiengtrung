import re
import unicodedata
from typing import Any


SKILL_LABELS = {
    "vocabulary": "Từ vựng",
    "grammar": "Ngữ pháp",
    "general": "Kiến thức tổng hợp",
}


TOPIC_RULES = [
    {
        "key": "numbers",
        "label": "Số đếm",
        "tokens": [
            "零", "一", "二", "两", "三", "四", "五",
            "六", "七", "八", "九", "十", "百", "千",
            "万",
            "không", "một", "hai", "ba", "bốn", "năm",
            "sáu", "bảy", "tám", "chín", "mười",
            "trăm", "nghìn", "vạn",
        ],
    },
    {
        "key": "time_date",
        "label": "Thời gian & ngày tháng",
        "tokens": [
            "年", "月", "日", "号", "星期", "点", "分",
            "今天", "明天", "昨天", "现在", "时候",
            "năm", "tháng", "ngày", "tuần", "giờ",
            "phút", "hôm nay", "ngày mai", "hôm qua",
        ],
    },
    {
        "key": "family",
        "label": "Gia đình",
        "tokens": [
            "爸爸", "妈妈", "哥哥", "姐姐", "弟弟",
            "妹妹", "爷爷", "奶奶", "儿子", "女儿",
            "妻子", "丈夫", "家",
            "bố", "mẹ", "anh", "chị", "em", "ông",
            "bà", "con trai", "con gái", "vợ", "chồng",
            "gia đình",
        ],
    },
    {
        "key": "people_pronouns",
        "label": "Con người & đại từ",
        "tokens": [
            "我", "你", "他", "她", "我们", "你们",
            "他们", "她们", "人", "朋友", "老师", "学生",
            "tôi", "bạn", "anh ấy", "cô ấy", "chúng tôi",
            "người", "bạn bè", "giáo viên", "học sinh",
        ],
    },
    {
        "key": "question_words",
        "label": "Từ để hỏi",
        "tokens": [
            "什么", "谁", "哪", "哪里", "哪儿", "几",
            "多少", "为什么", "怎么", "怎么样",
            "gì", "ai", "nào", "đâu", "bao nhiêu",
            "tại sao", "thế nào",
        ],
    },
    {
        "key": "places",
        "label": "Địa điểm",
        "tokens": [
            "学校", "医院", "商店", "商场", "饭店",
            "餐厅", "车站", "酒店", "教室", "北京",
            "中国",
            "trường", "bệnh viện", "cửa hàng",
            "nhà hàng", "ga", "trạm", "khách sạn",
            "lớp học", "bắc kinh", "trung quốc",
        ],
    },
    {
        "key": "food_drink",
        "label": "Ăn uống",
        "tokens": [
            "水", "茶", "咖啡", "奶茶", "米饭", "面条",
            "肉", "牛肉", "鱼", "菜", "苹果", "蛋糕",
            "nước", "trà", "cà phê", "trà sữa", "cơm",
            "mì", "thịt", "thịt bò", "cá", "rau",
            "táo", "bánh",
        ],
    },
    {
        "key": "daily_actions",
        "label": "Hoạt động hằng ngày",
        "tokens": [
            "吃", "喝", "去", "来", "回", "住", "看",
            "听", "说", "读", "写", "学习", "工作",
            "睡觉", "洗", "买", "坐", "走",
            "ăn", "uống", "đi", "đến", "về", "ở",
            "xem", "nghe", "nói", "đọc", "viết",
            "học", "làm việc", "ngủ", "rửa", "mua",
        ],
    },
    {
        "key": "colors_clothes",
        "label": "Màu sắc & quần áo",
        "tokens": [
            "颜色", "白色", "红色", "黑色", "蓝色",
            "裤子", "衣服", "裙子",
            "màu", "trắng", "đỏ", "đen", "xanh",
            "quần", "áo", "váy",
        ],
    },
]


GRAMMAR_HINTS = [
    "ngữ pháp",
    "cấu trúc",
    "sắp xếp",
    "trật tự",
    "câu đúng",
    "câu nào đúng",
    "dùng như thế nào",
    "điền từ",
]


VOCABULARY_HINTS = [
    "có nghĩa là gì",
    "nghĩa là gì",
    "nghĩa của",
    "từ nào",
    "chữ nào",
    "pinyin",
]


def normalize_text(
    value: str | None,
) -> str:
    if not value:
        return ""

    text = str(value).strip().lower()

    text = unicodedata.normalize(
        "NFD",
        text,
    )

    text = "".join(
        char
        for char in text
        if unicodedata.category(char)
        != "Mn"
    )

    text = re.sub(
        r"\s+",
        " ",
        text,
    )

    return text.strip()


def contains_token(
    text: str,
    token: str,
) -> bool:
    normalized_token = normalize_text(
        token
    )

    if not normalized_token:
        return False

    return normalized_token in text


def infer_topic(
    *values: str | None,
) -> dict:
    text = normalize_text(
        " ".join(
            str(value)
            for value in values
            if value
        )
    )

    best_rule = None
    best_score = 0

    for rule in TOPIC_RULES:
        score = sum(
            1
            for token in rule["tokens"]
            if contains_token(
                text,
                token,
            )
        )

        if score > best_score:
            best_rule = rule
            best_score = score

    if best_rule:
        return {
            "topic_key":
                best_rule["key"],
            "topic":
                best_rule["label"],
        }

    return {
        "topic_key": "general",
        "topic": "Kiến thức trong bài",
    }


def classify_answer(
    *,
    question: str,
    selected_answer: str | None,
    correct_answer: str,
    explanation_vi: str | None,
    vocabularies: list[Any],
    grammar_points: list[Any],
) -> dict:
    combined = normalize_text(
        " ".join(
            [
                question or "",
                selected_answer or "",
                correct_answer or "",
                explanation_vi or "",
            ]
        )
    )

    question_norm = normalize_text(
        question
    )

    correct_norm = normalize_text(
        correct_answer
    )

    explanation_norm = normalize_text(
        explanation_vi
    )

    # =====================================================
    # 1. MATCH TỪ VỰNG
    # =====================================================
    best_vocab = None
    best_vocab_score = 0

    for word in vocabularies:
        hanzi = normalize_text(
            getattr(
                word,
                "hanzi",
                "",
            )
        )

        pinyin = normalize_text(
            getattr(
                word,
                "pinyin",
                "",
            )
        )

        meaning = normalize_text(
            getattr(
                word,
                "meaning_vi",
                "",
            )
        )

        score = 0

        if (
            hanzi
            and hanzi in question_norm
        ):
            score += 5

        if (
            correct_norm
            and correct_norm
            in {
                hanzi,
                pinyin,
                meaning,
            }
        ):
            score += 6

        if (
            meaning
            and len(meaning) >= 2
            and meaning in question_norm
        ):
            score += 2

        if (
            hanzi
            and hanzi in explanation_norm
        ):
            score += 3

        if (
            meaning
            and meaning in explanation_norm
        ):
            score += 2

        if score > best_vocab_score:
            best_vocab = word
            best_vocab_score = score

    # =====================================================
    # 2. MATCH NGỮ PHÁP
    # =====================================================
    best_grammar = None
    best_grammar_score = 0

    grammar_intent = any(
        hint in question_norm
        for hint in [
            normalize_text(item)
            for item in GRAMMAR_HINTS
        ]
    )

    for grammar in grammar_points:
        title = normalize_text(
            getattr(
                grammar,
                "title",
                "",
            )
        )

        structure = normalize_text(
            getattr(
                grammar,
                "structure",
                "",
            )
        )

        example = normalize_text(
            getattr(
                grammar,
                "example_hanzi",
                "",
            )
        )

        score = 0

        if (
            title
            and len(title) >= 2
            and title in combined
        ):
            score += 5

        if (
            structure
            and len(structure) >= 2
            and structure in combined
        ):
            score += 6

        if (
            example
            and len(example) >= 3
            and example in question_norm
        ):
            score += 2

        if grammar_intent:
            score += 1

        if score > best_grammar_score:
            best_grammar = grammar
            best_grammar_score = score

    # =====================================================
    # 3. CHỌN NHÓM KIẾN THỨC
    # =====================================================
    if (
        best_grammar
        and best_grammar_score >= 5
        and best_grammar_score
        > best_vocab_score
    ):
        title = (
            getattr(
                best_grammar,
                "title",
                None,
            )
            or "Điểm ngữ pháp"
        )

        structure = getattr(
            best_grammar,
            "structure",
            None,
        )

        return {
            "skill_type": "grammar",
            "skill_label":
                SKILL_LABELS["grammar"],
            "topic_key":
                f"grammar:{normalize_text(title)}",
            "topic":
                f"Ngữ pháp: {title}",
            "knowledge_tag":
                structure or title,
            "knowledge_label":
                structure or title,
            "confidence":
                min(
                    100,
                    55
                    + best_grammar_score * 6,
                ),
            "source": "lesson_grammar",
        }

    if (
        best_vocab
        and best_vocab_score >= 5
    ):
        hanzi = getattr(
            best_vocab,
            "hanzi",
            "",
        )

        pinyin = getattr(
            best_vocab,
            "pinyin",
            "",
        )

        meaning = getattr(
            best_vocab,
            "meaning_vi",
            "",
        )

        topic = infer_topic(
            hanzi,
            pinyin,
            meaning,
            question,
            correct_answer,
            explanation_vi,
        )

        return {
            "skill_type":
                "vocabulary",
            "skill_label":
                SKILL_LABELS[
                    "vocabulary"
                ],
            **topic,
            "knowledge_tag":
                hanzi or meaning,
            "knowledge_label":
                (
                    f"{hanzi} ({pinyin}) — "
                    f"{meaning}"
                ).strip(),
            "confidence":
                min(
                    100,
                    55
                    + best_vocab_score * 5,
                ),
            "source":
                "lesson_vocabulary",
        }

    # =====================================================
    # 4. FALLBACK THEO CÂU HỎI
    # =====================================================
    if grammar_intent:
        return {
            "skill_type": "grammar",
            "skill_label":
                SKILL_LABELS["grammar"],
            "topic_key":
                "grammar:general",
            "topic":
                "Ngữ pháp tổng hợp",
            "knowledge_tag":
                "grammar_general",
            "knowledge_label":
                "Ngữ pháp tổng hợp",
            "confidence": 45,
            "source": "rule_fallback",
        }

    vocabulary_intent = any(
        normalize_text(hint)
        in question_norm
        for hint in VOCABULARY_HINTS
    )

    topic = infer_topic(
        question,
        selected_answer,
        correct_answer,
        explanation_vi,
    )

    if vocabulary_intent:
        return {
            "skill_type":
                "vocabulary",
            "skill_label":
                SKILL_LABELS[
                    "vocabulary"
                ],
            **topic,
            "knowledge_tag":
                correct_answer,
            "knowledge_label":
                correct_answer,
            "confidence": 45,
            "source": "rule_fallback",
        }

    return {
        "skill_type": "general",
        "skill_label":
            SKILL_LABELS["general"],
        **topic,
        "knowledge_tag":
            topic["topic_key"],
        "knowledge_label":
            topic["topic"],
        "confidence": 30,
        "source": "rule_fallback",
    }
