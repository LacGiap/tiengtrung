"""V15.5: conservative textbook transcription import, HSK1 lesson 1-3 only.

Command runs locally using the project's existing Postgres settings. NEVER calls AI.
It DOES NOT publish, reset learner activity, or modify topic/HSK2 courses.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sys

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
DATA_FILE = BACKEND / 'data' / 'hsk1_book_v155_part_a.json'
COURSE_CODE = 'HSK1_ED_2026'
CONFIRM = 'TOI_DA_DOI_CHIEU_PDF_BAI_1_3'
_CJK = re.compile(r'[\u3400-\u9fff]')


def load_data():
    dataset = json.loads(DATA_FILE.read_text(encoding='utf-8'))
    lessons = dataset['lessons']
    assert [v['lesson_number'] for v in lessons] == [1,2,3]
    assert dataset['metadata']['course_code'] == COURSE_CODE
    assert [len(v['vocabularies']) for v in lessons] == [12,15,18]
    for l in lessons:
        assert len(l['sections']) == 3
        assert [s['section_key'] for s in l['sections']] == ['book_dialogue_1','book_dialogue_2','book_dialogue_3']
        assert all(s['lines'] for s in l['sections'])
        assert len(set(w['hanzi'] for w in l['vocabularies'])) == len(l['vocabularies'])
        assert l['title'] and l['objective']
        lo, hi = l['pdf_page_range']
        for w in l['vocabularies'] + l['proper_nouns']:
            assert _CJK.search(w['hanzi']) and w['pinyin'] and not _CJK.search(w['pinyin']) and w['meaning_vi']
            assert lo <= w['source_pdf_page'] <= hi
        for s in l['sections']:
            assert lo <= s['source_pdf_page'] <= hi
            for line in s['lines']:
                assert line['speaker'] and _CJK.search(line['hanzi']) and line['pinyin'] and not _CJK.search(line['pinyin']) and line['meaning_vi']
                assert lo <= line['source_pdf_page'] <= hi
        for g in l['grammar_points']:
            assert g['title'] and g['explanation_vi'] and lo <= g['source_pdf_page'] <= hi
    return dataset


def verify_pdf(pdf, expected):
    if not pdf:
        return False, 'Chua cung cap --pdf. Ban co the --check nhung khong the --apply.'
    p=Path(pdf)
    if not p.is_file():
        return False, 'Khong tim thay PDF duoc chi dinh.'
    hasher=hashlib.sha256()
    with p.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):
            hasher.update(block)
    got=hasher.hexdigest()
    return got == expected, ('PDF khop dung SHA-256.' if got == expected else 'PDF KHAC BAN GOC. DUNG LAI, khong ap dung hoc lieu.')


def student_history(db, lesson_id):
    """Check every known learner table before modifying the lesson."""
    from sqlalchemy import select, func
    from app.models.user_lesson_progress import UserLessonProgress
    from app.models.user_lesson_section_progress import UserLessonSectionProgress
    from app.models.quiz_history import QuizAttempt
    from app.models.listening import UserListeningResult
    from app.models.user_vocabulary_review import UserVocabularyReview
    from app.models.learning_event import LearningEvent
    from app.models.vocabulary import Vocabulary
    direct = [UserLessonProgress, UserLessonSectionProgress, QuizAttempt, UserListeningResult, LearningEvent]
    result = {}
    for model in direct:
        count = db.scalar(select(func.count(model.id)).where(model.lesson_id == lesson_id)) or 0
        if count:result[model.__tablename__] = int(count)
    reviews = db.scalar(select(func.count(UserVocabularyReview.id)).join(
        Vocabulary, UserVocabularyReview.vocabulary_id == Vocabulary.id
    ).where(Vocabulary.lesson_id == lesson_id)) or 0
    if reviews:result['user_vocabulary_reviews'] = int(reviews)
    return result


def get_state(db, item):
    from sqlalchemy import select
    from app.models.course import Course
    from app.models.lesson import Lesson
    course=db.scalar(select(Course).where(Course.code==COURSE_CODE))
    if not course: return None, None, 'Khong co khoa HSK1_ED_2026'
    lesson=db.scalar(select(Lesson).where(Lesson.course_id==course.id, Lesson.lesson_number==item['lesson_number']))
    if not lesson: return course, None, f"Khong co Bai {item['lesson_number']} trong HSK1_ED_2026"
    return course,lesson,None


def matches(db, lesson, item):
    """Content idempotency check; never compare DB row IDs."""
    from sqlalchemy import select
    from sqlalchemy.orm import selectinload
    from app.models.vocabulary import Vocabulary
    from app.models.lesson_content import LessonSection
    from app.models.grammar_point import GrammarPoint
    from app.models.lesson_proper_noun import LessonProperNoun
    words=db.scalars(select(Vocabulary).where(Vocabulary.lesson_id==lesson.id).order_by(Vocabulary.order_index)).all()
    names=db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id==lesson.id).order_by(LessonProperNoun.order_index)).all()
    sections=db.scalars(select(LessonSection).options(selectinload(LessonSection.lines)).where(LessonSection.lesson_id==lesson.id).order_by(LessonSection.order_index)).all()
    grammar=db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id==lesson.id).order_by(GrammarPoint.order_index)).all()
    if len(words)!=len(item['vocabularies']) or len(names)!=len(item['proper_nouns']) or len(sections)!=3 or len(grammar)!=len(item['grammar_points']):return False
    if lesson.title != f"{item['title']} — {item['title_vi']}" or lesson.objective != item['objective']:return False
    for got,want in zip(words,item['vocabularies']):
        if (got.hanzi,got.pinyin,got.meaning_vi)!=(want['hanzi'],want['pinyin'],want['meaning_vi']):return False
    for got,want in zip(names,item['proper_nouns']):
        if (got.hanzi,got.pinyin,got.meaning_vi,got.source_pdf_page)!=(want['hanzi'],want['pinyin'],want['meaning_vi'],want['source_pdf_page']):return False
    for got,want in zip(sections,item['sections']):
        if got.section_key!=want['section_key'] or got.source_pdf_page!=want['source_pdf_page'] or len(got.lines)!=len(want['lines']):return False
        for x,y in zip(got.lines,want['lines']):
            if (x.speaker,x.hanzi,x.pinyin,x.meaning_vi,x.source_pdf_page)!=(y['speaker'],y['hanzi'],y['pinyin'],y['meaning_vi'],y['source_pdf_page']):return False
    for got,want in zip(grammar,item['grammar_points']):
        if (got.title,got.explanation_vi)!=(want['title'],want['explanation_vi']):return False
    return True


def counts(item):
    return f"{len(item['vocabularies'])} tu, {len(item['proper_nouns'])} danh tu rieng, 3 bai khoa/{sum(len(s['lines']) for s in item['sections'])} luot thoai, {len(item['grammar_points'])} muc ngu phap"


def replace_lesson(db, lesson, item, *, keep_exercises=False):
    from sqlalchemy import select,delete
    from app.models.vocabulary import Vocabulary
    from app.models.grammar_point import GrammarPoint
    from app.models.exercise import Exercise
    from app.models.lesson_content import LessonSection,LessonSectionLine,VocabularyExample,GrammarExample
    from app.models.lesson_proper_noun import LessonProperNoun
    from app.models.listening import ListeningExercise
    from app.models.lesson_publication_audit import LessonPublicationAudit
    from app.models.user_vocabulary_review import UserVocabularyReview
    vocab_ids=db.scalars(select(Vocabulary.id).where(Vocabulary.lesson_id==lesson.id)).all()
    grammar_ids=db.scalars(select(GrammarPoint.id).where(GrammarPoint.lesson_id==lesson.id)).all()
    if vocab_ids:
        db.execute(delete(VocabularyExample).where(VocabularyExample.vocabulary_id.in_(vocab_ids)))
    if grammar_ids:
        db.execute(delete(GrammarExample).where(GrammarExample.grammar_point_id.in_(grammar_ids)))
    # No learner activity and already backed-up; remove older content authored outside book.
    for model in (Vocabulary,LessonProperNoun,LessonSection,GrammarPoint):
        items=db.scalars(select(model).where(model.lesson_id==lesson.id)).all()
        for obj in items: db.delete(obj)
    if not keep_exercises:
        for model in (Exercise,ListeningExercise):
            for obj in db.scalars(select(model).where(model.lesson_id==lesson.id)).all():db.delete(obj)
    audit=db.scalar(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id==lesson.id))
    if audit is not None:db.delete(audit)
    db.flush()
    lesson.is_published=False
    lesson.title=f"{item['title']} — {item['title_vi']}"
    lesson.objective=item['objective']
    for order,w in enumerate(item['vocabularies'],start=1):
        db.add(Vocabulary(lesson_id=lesson.id,order_index=order,hanzi=w['hanzi'],pinyin=w['pinyin'],meaning_vi=w['meaning_vi'],word_type=w['word_type'],example_hanzi=None,example_pinyin=None,example_meaning_vi=None))
    for order,n in enumerate(item['proper_nouns'],start=1):
        db.add(LessonProperNoun(lesson_id=lesson.id,order_index=order,hanzi=n['hanzi'],pinyin=n['pinyin'],meaning_vi=n['meaning_vi'],source_pdf_page=n['source_pdf_page']))
    for s in item['sections']:
        sec=LessonSection(lesson_id=lesson.id,section_key=s['section_key'],section_type='dialogue',title=s['title'],source_type='textbook',order_index=s['order_index'],source_pdf_page=s['source_pdf_page'])
        for i,ln in enumerate(s['lines'],start=1):
            sec.lines.append(LessonSectionLine(order_index=i,speaker=ln['speaker'],hanzi=ln['hanzi'],pinyin=ln['pinyin'],meaning_vi=ln['meaning_vi'],source_pdf_page=ln['source_pdf_page']))
        db.add(sec)
    for i,g in enumerate(item['grammar_points'],start=1):
        db.add(GrammarPoint(lesson_id=lesson.id,order_index=i,title=g['title'],structure=g['structure'],explanation_vi=g['explanation_vi'],example_hanzi=g['example_hanzi'],example_pinyin=None,example_meaning_vi=None))
    db.flush()


def backup(db, lesson, source_sha, outdir):
    """Full per-row snapshot before any DELETE; no AI or network imports."""
    from sqlalchemy import select, inspect
    from app.models.vocabulary import Vocabulary
    from app.models.grammar_point import GrammarPoint
    from app.models.lesson_content import LessonSection, LessonSectionLine, VocabularyExample, GrammarExample
    from app.models.exercise import Exercise
    from app.models.listening import ListeningExercise
    from app.models.lesson_proper_noun import LessonProperNoun
    from app.models.lesson_publication_audit import LessonPublicationAudit
    def columns(obj):
        return {c.key:getattr(obj,c.key) for c in inspect(type(obj)).column_attrs}
    models = (Vocabulary,GrammarPoint,LessonSection,Exercise,ListeningExercise,LessonProperNoun,LessonPublicationAudit)
    snap = {'lesson':columns(lesson)}
    for model in models:
        snap[model.__tablename__] = [columns(obj) for obj in db.scalars(
            select(model).where(model.lesson_id == lesson.id)).all()]
    section_ids=[s['id'] for s in snap['lesson_sections']]
    vocab_ids=[v['id'] for v in snap['vocabularies']]
    grammar_ids=[g['id'] for g in snap['grammar_points']]
    if section_ids:
        snap['lesson_section_lines']=[columns(x) for x in db.scalars(select(LessonSectionLine).where(LessonSectionLine.section_id.in_(section_ids))).all()]
    if vocab_ids:
        snap['vocabulary_examples']=[columns(x) for x in db.scalars(select(VocabularyExample).where(VocabularyExample.vocabulary_id.in_(vocab_ids))).all()]
    if grammar_ids:
        snap['grammar_examples']=[columns(x) for x in db.scalars(select(GrammarExample).where(GrammarExample.grammar_point_id.in_(grammar_ids))).all()]
    content={'schema':'ChineseLearningAI_HSK1_BOOK_BACKUP_v155',
             'timestamp':datetime.now(timezone.utc).isoformat(),
             'source_sha256':source_sha,'lesson_id':lesson.id,'state':snap}
    outdir.mkdir(parents=True,exist_ok=True)
    path=outdir / f"HSK1_BAI_{lesson.lesson_number}_ID_{lesson.id}_BACKUP.json"
    if path.exists(): raise RuntimeError('Ban sao da ton tai, khong ghi de.')
    path.write_text(json.dumps(content,ensure_ascii=False,indent=2,default=str),encoding='utf-8')
    return path


def main():
    p=argparse.ArgumentParser(description='HSK1 1-3 trung thuc sach: check/replace protected lessons')
    p.add_argument('--offline-check',action='store_true',help='Only check source JSON, do not access DB')
    p.add_argument('--check',action='store_true',help='Preview only; never modify DB')
    p.add_argument('--apply',action='store_true',help='Replace selected lessons with explicit confirmation')
    p.add_argument('--lessons',default='1,2,3',help='comma-separated lesson numbers from 1,2,3')
    p.add_argument('--pdf',help='Exact 148-page scanned book PDF: hash checked before applying')
    p.add_argument('--confirm',default='')
    p.add_argument('--allow-unpublish',action='store_true',help='Allow overwriting a published lesson WITHOUT any student history; unpublishes it')
    p.add_argument('--keep-existing-exercises',action='store_true',help='Explicitly keep previously authored exercises (not guaranteed from the book)')
    args=p.parse_args()
    if args.apply and (args.offline_check or args.check):p.error('Chon duy nhat --apply HOAC --check')
    if not args.offline_check and not args.check and not args.apply:p.error('Phai chon --offline-check, --check hoac --apply')
    data=load_data(); all_items={v['lesson_number']:v for v in data['lessons']}
    try:
        numbers=[int(s.strip()) for s in args.lessons.split(',')]
        if not numbers or len(set(numbers))!=len(numbers) or any(n not in all_items for n in numbers):raise ValueError()
    except ValueError:p.error('Chi chon bai 1,2,3, khong trung lap')
    print('V15.5 - HSK1 NEW theo sach / BAN NHAP CAN TEACHER DOI CHIEU')
    for n in numbers:
        item=all_items[n]
        print(f"Bai {n} | PDF {item['pdf_page_range'][0]}-{item['pdf_page_range'][1]} | {counts(item)}")
    if args.offline_check:
        print('OFFLINE CHECK DAT; CHUA DOC/THAY DOI DATABASE. KHONG TU DONG CHUNG NHAN 100% NOI DUNG.')
        return 0
    is_pdf_correct, msg = verify_pdf(args.pdf,data['metadata']['source_pdf_sha256'])
    print(msg)
    if args.apply and not is_pdf_correct:
        print('DUNG: Can dung file PDF sach goc khop SHA-256.')
        return 2
    if args.apply and args.confirm != CONFIRM:
        print('DUNG: Phai doi chieu tung trang va nhap --confirm ' + CONFIRM)
        return 2
    from sqlalchemy import select
    from app.db.database import SessionLocal
    from app.models.lesson import Lesson
    db=SessionLocal()
    errors=0; updated=[]
    try:
        for n in numbers:
            item=all_items[n]
            try:
                course,lesson,error=get_state(db,item)
                if error:
                    print(f'Bai {n}: CHAN - {error}')
                    errors+=1; continue
                already=matches(db,lesson,item)
                usage=student_history(db,lesson.id)
                status=('DA TRUNG DU LIEU' if already else 'DA XUAT BAN' if lesson.is_published else 'BAN NHAP')
                if usage:status+='; CO LICH SU HOC '+str(usage)
                print(f'Bai {n} / ID {lesson.id}: {status}')
                if args.check or already:continue
                if usage:
                    print('  BO QUA: Co tien do hoc vien; su dung quy trinh V13 tu Teacher de xu ly rieng.')
                    errors+=1; continue
                if lesson.is_published and not args.allow_unpublish:
                    print('  BO QUA: Bai da xuat ban; them --allow-unpublish SAU KHI sao luu neu muon chuyen ve nhap.')
                    errors+=1;continue
                backup_dir=BACKEND/'backups'/'hsk1_book_v155'/datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S_%f')
                # Lock the lesson row and recheck history immediately before editing.
                locked=db.scalar(select(Lesson).where(Lesson.id==lesson.id).with_for_update())
                if locked is None or student_history(db,locked.id):
                    print('  BO QUA: Ban ghi da thay doi/du lieu hoc vien moi phat sinh.')
                    errors+=1;continue
                path=backup(db,locked,data['metadata']['source_pdf_sha256'],backup_dir)
                replace_lesson(db,locked,item,keep_exercises=args.keep_existing_exercises)
                db.commit()
                print(f'  THANH CONG: Da luu BAN NHAP, chua xuat ban. Backup: {path}')
                updated.append(n)
            except Exception as exc:
                db.rollback()
                print(f'Bai {n}: LOI, da rollback. {type(exc).__name__}: {exc}')
                errors+=1
    finally:db.close()
    if args.apply:
        print('Da cap nhat bai:',updated)
        print('DAU RA LA BAN NHAP; CHUA CO CHUNG NHAN DU 100% SACH. Teacher can duyet bai tap/nguon va xuat ban.')
    else:print('CHECK CHI DOC; CHUA SUA DATABASE.')
    return 0 if not errors else 3

if __name__=='__main__':raise SystemExit(main())
