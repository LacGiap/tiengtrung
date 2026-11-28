"""Teacher V4.1: preview and explicitly import verified PDF drafts into UNPUBLISHED lessons.

No Gemini calls; never updates or deletes existing lesson records.
No publication endpoint; Student/AI/Admin are not allowed.
"""
import hashlib
import json
import re
import unicodedata

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.db.database import get_db
from app.models.grammar_point import GrammarPoint
from app.models.lesson import Lesson
from app.models.lesson_proper_noun import LessonProperNoun
from app.models.lesson_content import LessonSection, LessonSectionLine
from app.models.textbook_draft_import import TextbookDraftImport
from app.models.textbook_extraction_draft import TextbookExtractionDraft
from app.models.textbook_material import TextbookMaterial
from app.models.user import User
from app.models.vocabulary import Vocabulary
from app.routers.teacher_materials import require_textbook_teacher
from app.services.textbook_page_extractor import validate_draft


router = APIRouter(prefix="/teacher/materials", tags=["Giáo viên - Duyệt học liệu V4"])

_CJK = re.compile(r"[\u3400-\u9fff]")


class ImportRequest(BaseModel):
    preview_token: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    confirm: bool
    verified_pdf: bool
    selected_keys: list[str] = Field(min_length=1, max_length=300)


def _normal(value: str | None) -> str:
    """Canonical spelling for conservative duplicate detection."""
    return "".join(
        ch for ch in unicodedata.normalize("NFKC", value or "").casefold()
        if not ch.isspace() and not unicodedata.category(ch).startswith("P")
    )


def _read(value) -> str:
    return value.strip() if isinstance(value, str) else ""


def _safe_hanzi(value: str) -> bool:
    return bool(_CJK.search(value))


def _safe_pinyin(value: str) -> bool:
    return bool(value) and not _CJK.search(value)


def _sha(value) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def _verified_context(db: Session, material_id: int, draft_id: int, lock: bool):
    material = db.get(TextbookMaterial, material_id)
    if material is None:
        raise HTTPException(404, "Không tìm thấy giáo trình.")
    draft_query = select(TextbookExtractionDraft).where(
        TextbookExtractionDraft.id == draft_id,
        TextbookExtractionDraft.material_id == material_id,
    )
    if lock:
        draft_query = draft_query.with_for_update()
    draft = db.scalar(draft_query)
    if draft is None:
        raise HTTPException(404, "Không tìm thấy bản nháp.")
    lesson_query = select(Lesson).where(Lesson.id == draft.lesson_id)
    if lock:
        lesson_query = lesson_query.with_for_update()
    lesson = db.scalar(lesson_query)
    if lesson is None or lesson.course_id != material.course_id:
        raise HTTPException(409, "Bản nháp không khớp khóa học / bài học.")
    if lesson.is_published:
        raise HTTPException(409, "Bài học đã xuất bản. V4.1 không cho sửa trực tiếp bài đã xuất bản.")
    if draft.status != "draft":
        raise HTTPException(409, "Bản nháp này đã được xử lý hoặc đã nhập trước đó.")
    if draft.teacher_edited_data is None:
        raise HTTPException(
            409,
            "Teacher phải đối chiếu PDF, chỉnh sửa/xác nhận và nhấn Lưu bản nháp trước khi nhập.",
        )
    previous = db.scalar(select(TextbookDraftImport).where(TextbookDraftImport.draft_id == draft.id))
    if previous is not None:
        raise HTTPException(409, "Bản nháp đã có lịch sử nhập, không thể nhập hai lần.")
    try:
        content = validate_draft(draft.teacher_edited_data, draft.page_start, draft.page_end)
    except ValueError as exc:
        raise HTTPException(422, "Bản nháp không hợp lệ; hãy kiểm tra và lưu lại.") from exc
    return lesson, draft, content


def _make_preview(db: Session, lesson: Lesson, draft: TextbookExtractionDraft, content: dict) -> dict:
    """The complete preview is recomputed against real DB on import: no client-supplied data."""
    existing_words = db.scalars(
        select(Vocabulary).where(Vocabulary.lesson_id == lesson.id).order_by(Vocabulary.id)
    ).all()
    existing_grammar = db.scalars(
        select(GrammarPoint).where(GrammarPoint.lesson_id == lesson.id).order_by(GrammarPoint.id)
    ).all()
    existing_names = db.scalars(
        select(LessonProperNoun).where(LessonProperNoun.lesson_id == lesson.id).order_by(LessonProperNoun.id)
    ).all()
    existing_sections = db.scalars(
        select(LessonSection).options(selectinload(LessonSection.lines))
        .where(LessonSection.lesson_id == lesson.id).order_by(LessonSection.id)
    ).all()
    word_map = {_normal(w.hanzi): w for w in existing_words}
    name_map = {_normal(name.hanzi): name for name in existing_names}
    grammar_map = {_normal(g.title): g for g in existing_grammar}
    section_signatures = {}
    existing_line_keys = set()
    for s in existing_sections:
        signature = tuple(_normal(line.hanzi) for line in sorted(s.lines, key=lambda x: x.order_index))
        if signature:
            section_signatures[signature] = s
            existing_line_keys.update(signature)
    added_words = set()
    added_names = set()
    added_grammar = set()
    added_lines = set()
    items = []

    def append(kind, page, index, title, state, reason, data):
        items.append({
            "key": f"{kind}:{page}:{index}",
            "kind": kind, "pdf_page": page, "title": title,
            "decision": state, "reason": reason,
            "data": data,
        })

    for page in content["pages"]:
        n = page["pdf_page"]
        for i, raw in enumerate(page["vocabularies"], start=1):
            data = {k: _read(raw.get(k)) for k in ("hanzi", "pinyin", "meaning_vi")}
            category = raw.get("category", "vocabulary")
            if category not in ("vocabulary", "proper_noun", "supplement"):
                # validate_draft rejects invalid categories; this check is defense in depth.
                raise HTTPException(422, "Loại mục từ không hợp lệ.")
            data["category"] = category
            key = _normal(data["hanzi"])
            kind = {"vocabulary": "vocabulary", "proper_noun": "proper_noun", "supplement": "supplement"}[category]
            if category == "supplement":
                state, why = "excluded", "Mục bổ trợ không được nhập vào học liệu chính thức."
            elif not (_safe_hanzi(data["hanzi"]) and _safe_pinyin(data["pinyin"]) and data["meaning_vi"]):
                state, why = "needs_review", "Thiếu Hán tự/Pinyin/nghĩa Việt hoặc nhầm Pinyin vào ô chữ Hán."
            elif len(data["hanzi"]) > 100 or len(data["pinyin"]) > 200 or len(data["meaning_vi"]) > 255:
                state, why = "needs_review", "Trường dữ liệu dài hơn giới hạn cột lưu mục từ."
            elif kind == "proper_noun":
                if key in name_map:
                    old = name_map[key]
                    same = _normal(old.pinyin) == _normal(data["pinyin"]) and _normal(old.meaning_vi) == _normal(data["meaning_vi"])
                    state, why = ("skip", "Danh từ riêng đã có trong bài.") if same else ("needs_review", "Danh từ riêng đã tồn tại nhưng Pinyin/nghĩa khác.")
                elif key in word_map or key in added_words:
                    state, why = "needs_review", "Mục này đã xuất hiện trong từ vựng chính thức. Teacher cần kiểm tra loại."
                elif key in added_names:
                    state, why = "skip", "Trùng danh từ riêng trong bản nháp."
                else:
                    state, why = "add", "Danh từ riêng mới; lưu riêng, không tính là từ mới HSK."
                    added_names.add(key)
            elif key in name_map or key in added_names:
                state, why = "needs_review", "Mục này đang thuộc danh từ riêng; không tự chuyển thành từ mới HSK."
            elif key in word_map:
                old = word_map[key]
                same = _normal(old.pinyin) == _normal(data["pinyin"]) and _normal(old.meaning_vi) == _normal(data["meaning_vi"])
                state, why = ("skip", "Đã có từ giống trong bài.") if same else ("needs_review", "Chữ Hán đã có nhưng Pinyin/nghĩa khác. Không tự ghi đè.")
            elif key in added_words:
                state, why = "skip", "Trùng từ với trang khác trong chính bản nháp."
            else:
                state, why = "add", "Từ mới chưa có trong bài."
                added_words.add(key)
            append(kind, n, i, data["hanzi"] or "(chưa có Hán tự)", state, why, data)

        for i, raw in enumerate(page["dialogues"], start=1):
            lines = [{k: _read(line.get(k)) for k in ("speaker","hanzi","pinyin","meaning_vi")}
                     for line in raw["lines"]]
            title = _read(raw.get("title")) or f"Bài khóa - PDF {n}, đoạn {i}"
            signature = tuple(_normal(line["hanzi"]) for line in lines)
            good = bool(lines) and len(title) <= 200 and all(
                _safe_hanzi(line["hanzi"]) and _safe_pinyin(line["pinyin"])
                and line["meaning_vi"] and len(line["speaker"]) <= 100
                for line in lines
            )
            data = {"title": title, "lines": lines}
            if not good:
                state, why = "needs_review", "Thiếu Hán tự/Pinyin/nghĩa, hoặc câu chưa đúng định dạng. Sửa trong V3 trước."
            elif signature in section_signatures:
                state, why = "skip", "Đoạn hội thoại đã có nguyên văn trong bài."
            elif any(k in existing_line_keys or k in added_lines for k in signature):
                state, why = "needs_review", "Một phần câu hội thoại đã có trong bài/bản nháp; tránh nhân đôi đoạn."
            else:
                state, why = "add", "Đoạn mới chưa có trong bài."
                added_lines.update(signature)
            append("dialogue", n, i, title, state, why, data)

        for i, raw in enumerate(page["grammar_points"], start=1):
            data = {k: _read(raw.get(k)) for k in ("title", "structure", "explanation_vi")}
            key = _normal(data["title"])
            if not data["title"] or not data["explanation_vi"]:
                state, why = "needs_review", "Thiếu tên điểm ngữ pháp hoặc phần giải thích."
            elif len(data["title"]) > 200 or len(data["structure"]) > 255:
                state, why = "needs_review", "Tên hoặc cấu trúc dài hơn giới hạn trong database."
            elif key in grammar_map:
                state, why = "needs_review", "Điểm ngữ pháp cùng tên đã có. Kiểm tra thủ công, không ghi đè."
            elif key in added_grammar:
                state, why = "skip", "Trùng mục ngữ pháp trong bản nháp."
            else:
                state, why = "add", "Điểm ngữ pháp chưa có trong bài."
                added_grammar.add(key)
            append("grammar", n, i, data["title"] or "(chưa đặt tên)", state, why, data)

        for i, raw in enumerate(page["exercises"], start=1):
            append("exercise", n, i, _read(raw.get("question"))[:120] or "(bài tập)",
                   "not_supported", "Bản trích xuất chưa có options/exercise_type: không thể nhập vào bảng bài tập chuẩn.",
                   {"question": _read(raw.get("question")), "answer": _read(raw.get("answer"))})

    # Token includes the reviewed draft and live official contents; stale previews cannot import.
    snapshot = {
        "lesson": [lesson.id, bool(lesson.is_published)],
        "draft": [draft.id, draft.status, draft.teacher_edited_data],
        "existing": {
            "words": [[w.id,w.order_index,w.hanzi,w.pinyin,w.meaning_vi] for w in existing_words],
            "proper_nouns": [[x.id,x.order_index,x.hanzi,x.pinyin,x.meaning_vi,x.source_pdf_page] for x in existing_names],
            "grammar": [[g.id,g.order_index,g.title,g.structure,g.explanation_vi] for g in existing_grammar],
            "sections": [[s.id,s.section_key,s.title,s.source_pdf_page,
                         [[l.id,l.order_index,l.hanzi,l.pinyin,l.meaning_vi] for l in s.lines]]
                        for s in existing_sections],
        },
    }
    token = _sha(snapshot)
    counts = {state: sum(1 for item in items if item["decision"] == state)
              for state in ("add", "skip", "needs_review", "not_supported", "excluded")}
    return {
        "draft_id": draft.id, "lesson_id": lesson.id, "lesson_title": lesson.title,
        "preview_token": token, "items": items, "counts": counts,
        "can_import": counts["add"] > 0,
        "publication": "not_published",
        "notice": "Danh từ riêng lưu riêng; mục bổ trợ không nhập. Chỉ Teacher chọn và xác nhận mục mới; không xuất bản.",
    }


@router.get("/{material_id}/drafts/{draft_id}/import-preview")
def preview_import(
    material_id: int, draft_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    lesson, draft, content = _verified_context(db, material_id, draft_id, lock=False)
    return _make_preview(db, lesson, draft, content)


@router.post("/{material_id}/drafts/{draft_id}/import")
def confirm_import(
    material_id: int, draft_id: int, payload: ImportRequest,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    if payload.confirm is not True or payload.verified_pdf is not True:
        raise HTTPException(400, "Teacher phải chủ động xác nhận đã đối chiếu PDF và đồng ý nhập.")
    try:
        lesson, draft, content = _verified_context(db, material_id, draft_id, lock=True)
        preview = _make_preview(db, lesson, draft, content)
        if preview["preview_token"] != payload.preview_token:
            raise HTTPException(409, "Dữ liệu đã thay đổi sau khi xem trước. Tải lại kế hoạch nhập.")
        if not preview["can_import"]:
            raise HTTPException(409, "Không có nội dung mới hợp lệ để nhập. Bài cũ được giữ nguyên.")
        selected = payload.selected_keys
        if len(set(selected)) != len(selected):
            raise HTTPException(400, "Danh sách mục Teacher chọn bị trùng.")
        allowed = {item["key"] for item in preview["items"] if item["decision"] == "add"}
        if not set(selected).issubset(allowed):
            raise HTTPException(409, "Có mục được chọn không hợp lệ hoặc đã trùng. Vui lòng xem lại kế hoạch nhập.")

        max_vocab = max(
            [w.order_index for w in db.scalars(select(Vocabulary).where(Vocabulary.lesson_id == lesson.id)).all()] or [0]
        )
        max_grammar = max(
            [g.order_index for g in db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id == lesson.id)).all()] or [0]
        )
        max_name = max(
            [x.order_index for x in db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id == lesson.id)).all()] or [0]
        )
        max_section = max(
            [s.order_index for s in db.scalars(select(LessonSection).where(LessonSection.lesson_id == lesson.id)).all()] or [0]
        )
        inserted = []
        for item in preview["items"]:
            if item["decision"] != "add" or item["key"] not in selected:
                continue
            kind, data, page = item["kind"], item["data"], item["pdf_page"]
            if kind == "vocabulary":
                max_vocab += 1
                record = Vocabulary(
                    lesson_id=lesson.id, hanzi=data["hanzi"], pinyin=data["pinyin"],
                    meaning_vi=data["meaning_vi"], order_index=max_vocab,
                )
                db.add(record)
                db.flush()
            elif kind == "proper_noun":
                max_name += 1
                record = LessonProperNoun(
                    lesson_id=lesson.id, hanzi=data["hanzi"], pinyin=data["pinyin"],
                    meaning_vi=data["meaning_vi"], source_pdf_page=page, order_index=max_name,
                )
                db.add(record)
                db.flush()
            elif kind == "dialogue":
                max_section += 1
                shortkey = _sha([lesson.id, draft.id, item["key"], data])[:12]
                record = LessonSection(
                    lesson_id=lesson.id, section_key=f"pdf{page}_d{draft.id}_{shortkey}",
                    section_type="dialogue", title=data["title"], order_index=max_section,
                    source_type="textbook", source_pdf_page=page,
                )
                db.add(record)
                db.flush()
                for idx, line in enumerate(data["lines"], start=1):
                    db.add(LessonSectionLine(
                        section_id=record.id, speaker=line["speaker"] or None,
                        hanzi=line["hanzi"], pinyin=line["pinyin"],
                        meaning_vi=line["meaning_vi"], order_index=idx,
                        source_pdf_page=page,
                    ))
            elif kind == "grammar":
                max_grammar += 1
                record = GrammarPoint(
                    lesson_id=lesson.id, title=data["title"], structure=data["structure"] or None,
                    explanation_vi=data["explanation_vi"], order_index=max_grammar,
                )
                db.add(record)
                db.flush()
            else:
                continue
            inserted.append({
                "kind": kind, "source_pdf_page": page, "source_key": item["key"], "record_id": record.id
            })
        summary = {
            "added": inserted,
            "skipped": [{"key": i["key"],
                         "reason": ("Teacher không chọn mục này." if i["decision"] == "add"
                                    else i["reason"]),
                         "decision": ("not_selected" if i["decision"] == "add" else i["decision"])}
                        for i in preview["items"] if i["decision"] != "add" or i["key"] not in selected],
            "counts": {**preview["counts"], "selected_for_import": len(inserted)},
            "publication": "not_published",
        }
        db.add(TextbookDraftImport(
            draft_id=draft.id, lesson_id=lesson.id, approved_by_id=current_user.id,
            content_sha256=_sha(content), summary=summary,
        ))
        draft.status = "imported"
        db.commit()
        return {
            "status": "imported", "lesson_id": lesson.id, "draft_id": draft.id,
            "summary": summary, "lesson_is_published": False,
            "message": "Teacher đã nhập các mục mới được kiểm tra. Bài học vẫn CHƯA xuất bản.",
        }
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Dữ liệu bị trùng hoặc thay đổi khi nhập. Tải lại trang để kiểm tra.") from exc
    except Exception:
        db.rollback()
        raise
