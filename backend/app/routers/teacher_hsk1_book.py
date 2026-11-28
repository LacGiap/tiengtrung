"""Teacher-only, lesson-bounded extraction of the uploaded scanned NEW HSK1 textbook.

All page numbers are 1-based PDF viewer pages, not the printed folios.
Only creates TextbookExtractionDraft rows; never edits/publishes learning content.
Cross-course source PDF is allowed only for the dedicated HSK1_ED_2026 course
and a validated 148-page HSK1 textbook, not for other material/course pairs.
"""
import json
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.textbook_material import TextbookMaterial
from app.models.textbook_extraction_draft import TextbookExtractionDraft
from app.models.user import User
from app.routers.teacher_materials import _material_file, require_textbook_teacher
from app.services.textbook_page_extractor import extract_as_draft

router = APIRouter(prefix="/teacher/materials", tags=["Giáo viên - Theo từng bài NEW HSK1"])
DATA_FILE = Path(__file__).resolve().parents[2] / "data" / "hsk1_pdf_lesson_manifest.json"
TARGET_COURSE_CODE = "HSK1_ED_2026"
PAGES_PER_CHUNK = 2


def _manifest() -> dict:
    return json.loads(DATA_FILE.read_text(encoding="utf-8"))


def _book_material(db: Session, material_id: int) -> TextbookMaterial:
    material = db.get(TextbookMaterial, material_id)
    if material is None:
        raise HTTPException(404, "Không tìm thấy tài liệu PDF.")
    if not (material.page_count == 148 and "hsk1" in material.original_filename.lower().replace(" ", "")):
        raise HTTPException(409, "Bản đồ trang này chỉ dành cho cuốn NEW HSK1 (3.0), PDF 148 trang. Nếu tài liệu khác, không dùng bản đồ này.")
    expected=_manifest()["source_sha256"]
    if material.sha256.lower() != expected.lower():
        raise HTTPException(409, "PDF này không trùng bản NEW HSK1 (3.0) đã đối chiếu 148 trang. Hãy tải đúng file HSK1 (3.0).pdf lên hoặc yêu cầu cập nhật bản đồ trang, không tự nhận dạng sai trang.")
    _material_file(material)  # Always verify actual stored file exists.
    return material


def _lesson(db: Session, number: int) -> tuple[Course, Lesson]:
    course = db.scalar(select(Course).where(Course.code == TARGET_COURSE_CODE))
    if course is None:
        raise HTTPException(409, "Chưa có khóa HSK1_ED_2026. Hãy nhập các bài HSK1 mới trước.")
    lesson = db.scalar(select(Lesson).where(Lesson.course_id == course.id, Lesson.lesson_number == number))
    if lesson is None:
        raise HTTPException(409, f"Khóa HSK1 mới chưa có Bài {number} để liên kết.")
    return course, lesson


def _entry(number: int) -> dict:
    if not 1 <= number <= 15:
        raise HTTPException(400, "Chỉ chọn một bài từ 1 đến 15.")
    return _manifest()["lessons"][number - 1]


def _chunks(entry: dict) -> list[tuple[int, int]]:
    a, b = entry["pdf_page_start"], entry["pdf_page_end"]
    return [(i, min(i + PAGES_PER_CHUNK - 1, b)) for i in range(a, b + 1, PAGES_PER_CHUNK)]


def _drafts(db: Session, material_id: int, lesson_id: int) -> list[TextbookExtractionDraft]:
    return db.scalars(select(TextbookExtractionDraft).where(
        TextbookExtractionDraft.material_id == material_id,
        TextbookExtractionDraft.lesson_id == lesson_id,
    ).order_by(TextbookExtractionDraft.id.desc())).all()


def _chunk_state(db: Session, material_id: int, lesson: Lesson, entry: dict) -> list[dict]:
    stored = _drafts(db, material_id, lesson.id)
    output = []
    for index, (start, end) in enumerate(_chunks(entry)):
        match = next((d for d in stored if d.page_start == start and d.page_end == end), None)
        output.append({
            "chunk_index": index, "page_start": start, "page_end": end,
            "draft_id": match.id if match else None,
            "draft_status": match.status if match else None,
            "teacher_reviewed": match.teacher_edited_data is not None if match else False,
        })
    return output


@router.get("/{material_id}/hsk1-book-plan")
def book_plan(
    material_id: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = _book_material(db, material_id)
    manifest = _manifest()
    output = []
    for entry in manifest["lessons"]:
        course, lesson = _lesson(db, entry["lesson_number"])
        chunks = _chunk_state(db, material.id, lesson, entry)
        output.append({
            **entry, "course_id": course.id, "lesson_id": lesson.id,
            "lesson_title_in_database": lesson.title,
            "is_published": bool(lesson.is_published),
            "chunks": chunks,
        })
    return {
        "material_id": material.id,
        "material_filename": material.original_filename,
        "pdf_page_count": material.page_count,
        "source_course_id": material.course_id,
        "target_course_code": TARGET_COURSE_CODE,
        "lessons": output,
        "notice": "Chỉ lấy trang của MỘT bài được chọn. Trích xuất chỉ tạo nháp, không ghi đè dữ liệu hay tự xuất bản. PDF có thể thuộc khóa cũ nhưng bản nháp liên kết riêng với khóa HSK1 mới.",
    }


class ExtractChunkRequest(BaseModel):
    lesson_number: int = Field(ge=1, le=15)
    chunk_index: int = Field(ge=0, le=20)


@router.post("/{material_id}/hsk1-extract-chunk", status_code=status.HTTP_200_OK)
def extract_chunk(
    material_id: int,
    payload: ExtractChunkRequest,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = _book_material(db, material_id)
    entry = _entry(payload.lesson_number)
    _, lesson = _lesson(db, payload.lesson_number)
    parts = _chunks(entry)
    if payload.chunk_index >= len(parts):
        raise HTTPException(400, "Chỉ số nhóm trang không thuộc bài đã chọn.")
    start, end = parts[payload.chunk_index]
    existing = next((d for d in _drafts(db, material.id, lesson.id)
                     if d.page_start == start and d.page_end == end), None)
    if existing:
        return {
            "draft_id": existing.id, "page_start": start, "page_end": end,
            "reused": True, "reviewed": existing.teacher_edited_data is not None,
            "status": existing.status,
        }
    try:
        model, content = extract_as_draft(_material_file(material), start, end, entry["title_hanzi"])
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    draft = TextbookExtractionDraft(
        material_id=material.id,
        lesson_id=lesson.id,
        created_by_id=current_user.id,
        page_start=start, page_end=end,
        model_name=model,
        status="draft", extracted_data=content,
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return {"draft_id": draft.id, "page_start": start, "page_end": end, "reused": False, "reviewed": False, "status": "draft"}


@router.get("/{material_id}/hsk1-book-lesson/{lesson_number}/summary")
def book_lesson_summary(
    material_id: int, lesson_number: int,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    material = _book_material(db, material_id)
    entry = _entry(lesson_number)
    _, lesson = _lesson(db, lesson_number)
    chunks = _chunk_state(db, material.id, lesson, entry)
    all_extracted = bool(chunks) and all(chunk["draft_id"] is not None for chunk in chunks)
    all_reviewed = all_extracted and all(chunk["teacher_reviewed"] for chunk in chunks)
    return {
        "lesson_number": lesson_number,
        "lesson_id": lesson.id,
        "lesson_title": entry["title_hanzi"],
        "pdf_pages": [entry["pdf_page_start"], entry["pdf_page_end"]],
        "chunks": chunks,
        "all_pages_extracted": all_extracted,
        "all_pages_reviewed": all_reviewed,
        "can_publish_directly": False,
        "notice": "Bản nháp từng trang được lưu riêng. Teacher phải soát Hán tự, Pinyin, nghĩa, ngữ pháp và bài tập trước khi nhập. Bài đã xuất bản không bị ghi đè.",
    }

# Replace an INCOMPLETE, SELF-AUTHORED HSK1 lesson with thoroughly reviewed source
# material, ONE lesson at a time. All older records are archived before mutation.
# This endpoint never touches CD_ subject courses.
import hashlib
import re
from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import func
from app.models.vocabulary import Vocabulary
from app.models.grammar_point import GrammarPoint
from app.models.exercise import Exercise
from app.models.lesson_content import LessonSection, LessonSectionLine
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.lesson_proper_noun import LessonProperNoun
from app.models.textbook_draft_import import TextbookDraftImport
from app.models.textbook_extraction_draft import TextbookExtractionDraft
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import UserLessonSectionProgress
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.quiz_history import QuizAttempt
from app.models.listening import UserListeningResult, ListeningExercise

QUIZ_FILE = Path(__file__).resolve().parents[2] / "data" / "hsk1_review_quiz_drafts.json"
_CJK = re.compile(r"[\u3400-\u9fff]")


def _read(s):
    return s.strip() if isinstance(s, str) else ""


def _verified(db, material, lesson, entry):
    from app.services.textbook_page_extractor import validate_draft
    chunks = _chunk_state(db, material.id, lesson, entry)
    if not chunks or not all(c['draft_id'] is not None and c['teacher_reviewed'] for c in chunks):
        raise HTTPException(409, 'Chưa nhận diện và đối chiếu đầy đủ tất cả trang của bài. Hãy kiểm tra từng bản nháp trước.')
    pages = []
    for c in chunks:
        d = db.get(TextbookExtractionDraft, c['draft_id'])
        if d is None or d.teacher_edited_data is None:
            raise HTTPException(409, 'Thiếu bản nháp đã được Teacher xác nhận.')
        try:
            checked = validate_draft(d.teacher_edited_data, d.page_start, d.page_end)
        except ValueError as e:
            raise HTTPException(422, f'Bản nháp {d.id} không hợp lệ: {e}') from e
        pages.extend(checked['pages'])
    pages.sort(key=lambda p:p['pdf_page'])
    if [p['pdf_page'] for p in pages] != list(range(entry['pdf_page_start'], entry['pdf_page_end']+1)):
        raise HTTPException(409, 'Trang PDF bị thiếu, lặp hoặc nằm ngoài phạm vi bài.')
    words=[]; w_seen=set(); names=[]; n_seen=set(); grammar=[]; g_seen=set(); dialogues=[]; issues=[]
    for page in pages:
        n=page['pdf_page']
        if page['warnings']:
            # Warnings can remain informational; Teacher must clear them by editing if doubtful.
            issues.extend(f'Trang {n}: {s[:130]}' for s in page['warnings'] if _read(s))
        for w in page['vocabularies']:
            category = w.get('category','vocabulary')
            if category == 'supplement': continue
            key=_read(w.get('hanzi'))
            seen = n_seen if category == 'proper_noun' else w_seen
            if not key or key in seen: continue
            pinyin=_read(w.get('pinyin')); meaning=_read(w.get('meaning_vi'))
            if not (_CJK.search(key) and pinyin and not _CJK.search(pinyin) and meaning):
                issues.append(f'Trang {n}: từ {key or "(trống)"} thiếu Hán/Pinyin/nghĩa Việt')
            else:
                target=names if category=='proper_noun' else words
                target.append(dict(hanzi=key,pinyin=pinyin,meaning_vi=meaning,pdf_page=n));seen.add(key)
        for g in page['grammar_points']:
            title=_read(g.get('title')); expl=_read(g.get('explanation_vi'))
            if title and title not in g_seen:
                if not expl:
                    issues.append(f'Trang {n}: ngữ pháp {title[:35]} chưa có giải thích tiếng Việt')
                else:
                    grammar.append(dict(title=title,structure=_read(g.get('structure')),explanation_vi=expl,pdf_page=n));g_seen.add(title)
        for d in page['dialogues']:
            lines=[]
            for l in d.get('lines',[]):
                hanzi=_read(l.get('hanzi')); pinyin=_read(l.get('pinyin')); meaning=_read(l.get('meaning_vi'))
                if not (hanzi and pinyin and meaning and _CJK.search(hanzi) and not _CJK.search(pinyin)):
                    issues.append(f'Trang {n}: câu bài khóa thiếu Hán/Pinyin/nghĩa')
                else:
                    lines.append(dict(speaker=_read(l.get('speaker')),hanzi=hanzi,pinyin=pinyin,meaning_vi=meaning))
            if lines:
                dialogues.append(dict(title=_read(d.get('title')) or 'Bài khóa',lines=lines,pdf_page=n))
    if len(words)<5: issues.append('Bài chưa có ít nhất 5 từ mới hợp lệ. Kiểm tra lại tất cả bảng 生词 trên PDF.')
    if not dialogues or sum(len(x['lines']) for x in dialogues)<3:issues.append('Bài thiếu ít nhất 3 câu hội thoại hợp lệ.')
    if lesson.lesson_number!=1 and not grammar: issues.append('Chưa có ngữ pháp; rà soát phần 小语讲堂 trong bài.')
    # Supplementary exercises are authored, not scanned; Teacher must opt in separately.
    bank=json.loads(QUIZ_FILE.read_text(encoding='utf-8'))['questions']
    questions=[q for q in bank if q['lesson_number']==lesson.lesson_number]
    return pages,words,names,grammar,dialogues,questions,issues,chunks


def _usage(db, lesson):
    wid=select(Vocabulary.id).where(Vocabulary.lesson_id==lesson.id)
    return {
        'lesson_progress':db.scalar(select(func.count(UserLessonProgress.id)).where(UserLessonProgress.lesson_id==lesson.id)) or 0,
        'section_progress':db.scalar(select(func.count(UserLessonSectionProgress.id)).where(UserLessonSectionProgress.lesson_id==lesson.id)) or 0,
        'quiz_attempts':db.scalar(select(func.count(QuizAttempt.id)).where(QuizAttempt.lesson_id==lesson.id)) or 0,
        'listening_results':db.scalar(select(func.count(UserListeningResult.id)).where(UserListeningResult.lesson_id==lesson.id)) or 0,
        'vocabulary_reviews':db.scalar(select(func.count(UserVocabularyReview.id)).where(UserVocabularyReview.vocabulary_id.in_(wid))) or 0,
    }


def _token(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,default=str).encode()).hexdigest()


def _archive_snapshot(db, lesson, material, reviewed, counts, usage):
    vocab=db.scalars(select(Vocabulary).where(Vocabulary.lesson_id==lesson.id).order_by(Vocabulary.order_index)).all()
    grammar=db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id==lesson.id).order_by(GrammarPoint.order_index)).all()
    exercise=db.scalars(select(Exercise).where(Exercise.lesson_id==lesson.id).order_by(Exercise.order_index)).all()
    names=db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id==lesson.id).order_by(LessonProperNoun.order_index)).all()
    sections=db.scalars(select(LessonSection).where(LessonSection.lesson_id==lesson.id).order_by(LessonSection.order_index)).all()
    audits=db.scalars(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id==lesson.id)).all()
    snapshot={
        'archived_at':datetime.now(timezone.utc).isoformat(),
        'reason':'replace_by_teacher_reviewed_NEW_HSK1_2026_textbook',
        'lesson':dict(id=lesson.id,course_id=lesson.course_id,number=lesson.lesson_number,title=lesson.title,objective=lesson.objective,is_published=lesson.is_published),
        'source_material':dict(id=material.id,sha256=material.sha256,filename=material.original_filename),
        'source_review_token':reviewed,
        'new_counts':counts,'student_usage_checked':usage,
        'vocabularies':[dict(id=w.id,hanzi=w.hanzi,pinyin=w.pinyin,meaning_vi=w.meaning_vi,word_type=w.word_type,order_index=w.order_index) for w in vocab],
        'grammar':[dict(id=g.id,title=g.title,structure=g.structure,explanation_vi=g.explanation_vi,order_index=g.order_index) for g in grammar],
        'proper_nouns':[dict(id=n.id,hanzi=n.hanzi,pinyin=n.pinyin,meaning_vi=n.meaning_vi,order_index=n.order_index) for n in names],
        'exercises':[dict(id=e.id,question=e.question,options=e.options,correct_answer=e.correct_answer,order_index=e.order_index) for e in exercise],
        'sections':[dict(id=s.id,key=s.section_key,title=s.title,source_type=s.source_type,source_pdf_page=s.source_pdf_page,lines=[dict(speaker=l.speaker,hanzi=l.hanzi,pinyin=l.pinyin,meaning_vi=l.meaning_vi) for l in s.lines]) for s in sections],
        'publication_audit':[dict(id=a.id,checksum=a.content_sha256,checklist=a.checklist,counts=a.content_counts,published_at=str(a.published_at)) for a in audits],
    }
    return snapshot


def _revision(db, material_id, lesson_number):
    material=_book_material(db,material_id); entry=_entry(lesson_number)
    _,lesson=_lesson(db,lesson_number)
    pages,words,names,grammar,dialogues,questions,issues,chunks=_verified(db,material,lesson,entry)
    usage=_usage(db,lesson)
    if sum(usage.values()):issues.append('Bài có dữ liệu học viên. Không thể thay thế trực tiếp; cần quy trình tạo phiên bản mới bảo toàn tiến độ.')
    related={
        'lesson_id':lesson.id,'lesson_number':lesson_number,'published':bool(lesson.is_published),
        'current_title':lesson.title,'textbook_title':entry['title_hanzi'],
        'pages':[entry['pdf_page_start'],entry['pdf_page_end']],
        'counts':dict(pages=len(pages),vocab=len(words),proper_nouns=len(names),grammar=len(grammar),dialogue_sections=len(dialogues),dialogue_lines=sum(len(x['lines']) for x in dialogues),supplementary_questions=len(questions)),
        'usage':usage,'issues':issues,
        'draft_ids':[c['draft_id'] for c in chunks],
        'draft_payload_hashes':[_token(db.get(TextbookExtractionDraft,c['draft_id']).teacher_edited_data) for c in chunks],
        'existing_counts':dict(vocab=db.scalar(select(func.count(Vocabulary.id)).where(Vocabulary.lesson_id==lesson.id)) or 0,grammar=db.scalar(select(func.count(GrammarPoint.id)).where(GrammarPoint.lesson_id==lesson.id)) or 0,exercises=db.scalar(select(func.count(Exercise.id)).where(Exercise.lesson_id==lesson.id)) or 0),
    }
    related['review_token']=_token(related)
    related['can_replace']=not issues
    return material,lesson,entry,words,names,grammar,dialogues,questions,related


@router.get('/{material_id}/hsk1-book-lesson/{lesson_number}/replace-preview')
def replace_preview(material_id:int,lesson_number:int,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    return _revision(db,material_id,lesson_number)[-1]


class ReplaceRequest(BaseModel):
    review_token:str=Field(min_length=64,max_length=64,pattern=r'^[0-9a-f]{64}$')
    confirmed_book_pages:bool
    confirmed_supplementary_questions:bool
    confirmed_reset_publication:bool
    confirmation_text:str


@router.post('/{material_id}/hsk1-book-lesson/{lesson_number}/replace')
def replace_book_lesson(material_id:int,lesson_number:int,payload:ReplaceRequest,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    if not (payload.confirmed_book_pages and payload.confirmed_supplementary_questions and payload.confirmed_reset_publication):
        raise HTTPException(400,'Teacher cần đánh dấu đầy đủ các bước kiểm duyệt và đặt lại trạng thái xuất bản.')
    if payload.confirmation_text != f'SUA BAI {lesson_number}':
        raise HTTPException(400,f'Nhập đúng SUA BAI {lesson_number} để xác nhận sửa đúng một bài.')
    # Lock the specific lesson before rechecking student usage and the preview token.
    _, original_lesson = _lesson(db, lesson_number)
    db.scalar(select(Lesson).where(Lesson.id == original_lesson.id).with_for_update())
    material,lesson,entry,words,names,grammar,dialogues,questions,review=_revision(db,material_id,lesson_number)
    if review['review_token']!=payload.review_token:
        raise HTTPException(409,'Nội dung đã thay đổi từ khi xem trước. Cần xem lại trước khi thay thế.')
    if not review['can_replace']:
        raise HTTPException(409,'Bài chưa đủ điều kiện thay thế. Hãy sửa cảnh báo ở phần xem trước.')
    try:
        archive=_archive_snapshot(db,lesson,material,review['review_token'],review['counts'],review['usage'])
        target=Path(__file__).resolve().parents[2]/'storage'/'hsk1_revisions'
        target.mkdir(parents=True,exist_ok=True)
        archive_path=target/f'lesson_{lesson.id}_{uuid4().hex}.json'
        # Refuse to overwrite or silently skip the archival step.
        with archive_path.open('x',encoding='utf-8') as file:
            json.dump(archive,file,ensure_ascii=False,indent=2)
        # Published content is withdrawn; Teacher must manually republish.
        lesson.is_published=False
        for audit in db.scalars(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id==lesson.id)).all():db.delete(audit)
        db.flush()
        for model in (Vocabulary,GrammarPoint,Exercise,LessonSection,LessonProperNoun):
            for record in db.scalars(select(model).where(model.lesson_id==lesson.id)).all():db.delete(record)
        db.flush()
        lesson.title=f'{entry["title_hanzi"]} — {entry["title_vi"]}'
        lesson.objective=f'Bám sát NEW HSK1 (3.0) Bài {lesson_number}, PDF {entry["pdf_page_start"]}–{entry["pdf_page_end"]}. Từ mới, bài khóa, ngữ pháp và bài luyện được Teacher đối chiếu.'
        for index,w in enumerate(words,1):
            db.add(Vocabulary(lesson_id=lesson.id,hanzi=w['hanzi'],pinyin=w['pinyin'],meaning_vi=w['meaning_vi'],order_index=index))
        for index,name in enumerate(names,1):
            db.add(LessonProperNoun(lesson_id=lesson.id,hanzi=name['hanzi'],pinyin=name['pinyin'],meaning_vi=name['meaning_vi'],source_pdf_page=name['pdf_page'],order_index=index))
        for index,g in enumerate(grammar,1):
            db.add(GrammarPoint(lesson_id=lesson.id,title=g['title'][:200],structure=g['structure'][:255] or None,explanation_vi=g['explanation_vi'],order_index=index))
        for index,d in enumerate(dialogues,1):
            sec=LessonSection(lesson_id=lesson.id,section_key=f'book{lesson_number}_dialogue{index}',section_type='dialogue',title=d['title'][:200],order_index=index,source_type='textbook',source_pdf_page=d['pdf_page'])
            db.add(sec);db.flush()
            for j,l in enumerate(d['lines'],1):
                db.add(LessonSectionLine(section_id=sec.id,order_index=j,speaker=l['speaker'][:100] or None,hanzi=l['hanzi'],pinyin=l['pinyin'],meaning_vi=l['meaning_vi'],source_pdf_page=d['pdf_page']))
        for index,q in enumerate(questions,1):
            db.add(Exercise(lesson_id=lesson.id,exercise_type='multiple_choice',question=q['question'],options=q['options'],correct_answer=q['correct_answer'],explanation_vi=q['explanation_vi'],order_index=index))
        for c in _chunk_state(db,material.id,lesson,entry):
            draft=db.get(TextbookExtractionDraft,c['draft_id'])
            if draft.status=='draft':
                db.add(TextbookDraftImport(draft_id=draft.id,lesson_id=lesson.id,approved_by_id=current_user.id,content_sha256=_token(draft.teacher_edited_data),summary={'source':'lesson_bounded_teacher_replacement','pdf_pages':[draft.page_start,draft.page_end],'archive_path':str(archive_path)}))
                draft.status='imported'
        db.commit()
        return {'ok':True,'lesson_id':lesson.id,'lesson_number':lesson_number,'is_published':False,'archived_previous_content':True,'archive_file':archive_path.name,'message':f'Đã sửa riêng Bài {lesson_number} từ bản PDF Teacher duyệt. Bài đã chuyển thành nháp; cần kiểm tra và xuất bản lại.'}
    except Exception:
        db.rollback()
        raise
