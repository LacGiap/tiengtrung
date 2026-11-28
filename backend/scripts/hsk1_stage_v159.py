"""V15.9: read-only inspect or safely STAGE new 8-15 HSK1 book versions.

Never overwrites live Lesson/Vocabulary/Grammar/Exercise/Progress records.
Staged versions cannot become student-visible without Teacher review/release.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import sys

BACKEND=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BACKEND))
SOURCE=BACKEND/'data'/'hsk1_book_v159_part_c.json'
EXPECTED_SHA='99ca3e635bbf99bcbbe003e32a0dbdf7ad0af2300b7380959d647e1028cf2764'
CONFIRM='TAO_BAN_NHAP_HSK1_BAI_8_15'


def load_data():
    data=json.loads(SOURCE.read_text(encoding='utf-8'))
    if data['metadata'].get('source_pdf_sha256') != EXPECTED_SHA:
        raise ValueError('SHA256 sach trong metadata khong khop.')
    if data['metadata'].get('course_code')!='HSK1_ED_2026':
        raise ValueError('Ma khoa hoc khong khop.')
    lessons=data.get('lessons',[])
    if [x['lesson_number'] for x in lessons]!=[8,9,10,11,12,13,14,15]:
        raise ValueError('Phai co chinh xac 8 bai: 8 den 15.')
    expect={8:(23,3),9:(23,3),10:(23,3),11:(25,3),
            12:(24,3),13:(20,3),14:(26,3),15:(17,1)}
    for l in lessons:
        n=l['lesson_number']; lo,hi=l['pdf_page_range']
        if (len(l['vocabularies']),len(l['grammar_points'])) != expect[n]:
            raise ValueError(f'Bai {n}: khong khop so muc tu/nguphap')
        sections=l.get('sections',[])
        if [s['section_key'] for s in sections]!=['book_dialogue_1','book_dialogue_2','book_dialogue_3']:
            raise ValueError(f'Bai {n} thieu 3 bai khoa.')
        # Textbook intentionally repeats some Hanzi with distinct senses.
        # Preserve the printed numbering (B12 天, B14 上).
        if len(set(w['book_item_no'] for w in l['vocabularies'])) != len(l['vocabularies']):
            raise ValueError(f'Bai {n}: so thu tu tu vung bi trung')
        for w in l['vocabularies'] + l['proper_nouns']:
            if not w['hanzi'] or not w['pinyin'] or not w['meaning_vi'] or not lo<=w['source_pdf_page']<=hi:
                raise ValueError(f'Bai {n}: loi tu vung.')
        for s in sections:
            if not s['lines'] or not lo<=s['source_pdf_page']<=hi:
                raise ValueError(f'Bai {n}: loi bai khoa')
            for ln in s['lines']:
                if any(not ln.get(k) for k in ('speaker','hanzi','pinyin','meaning_vi')):
                    raise ValueError(f'Bai {n}: loi luot hoi thoai')
                if not lo<=ln['source_pdf_page']<=hi: raise ValueError(f'Bai {n}: sai trang')
        if not l['title'] or not l['objective']:
            raise ValueError(f'Bai {n}: thieu ten/muc tieu')
        expected_turns={8:14,9:14,10:16,11:14,12:14,13:14,14:15,15:14}
        if sum(len(s['lines']) for s in sections)!=expected_turns[n]:
            raise ValueError(f'Bai {n}: khong dung so luot thoai')
        if [w['book_item_no'] for w in l['vocabularies']] != list(range(1,len(l['vocabularies'])+1)):
            raise ValueError(f'Bai {n}: so thu tu tu vung khong lien tuc')
        if (l.get('transcription_status')!='teacher_review_required' or
            l.get('objective_is_verbatim') is not False):
            raise ValueError(f'Bai {n}: phai la ban can Teacher doi chieu')
    return data


def main():
    p=argparse.ArgumentParser(description='V15.9 HSK1 8-15: stage immutable draft')
    actions=p.add_mutually_exclusive_group(required=True)
    actions.add_argument('--check',action='store_true',help='Doc DB va PDF, KHONG ghi')
    actions.add_argument('--stage',action='store_true',help='Chi tao ban nhap moi cho Teacher')
    actions.add_argument('--offline-check',action='store_true',help='Kiem tra JSON ma khong can DB')
    p.add_argument('--lessons',default='8,9,10,11,12,13,14,15')
    p.add_argument('--pdf',help='Duong dan file scan HSK1 goc 148 trang')
    p.add_argument('--confirm',default='')
    args=p.parse_args()
    data=load_data();items={i['lesson_number']:i for i in data['lessons']}
    try:
        numbers=[int(n.strip()) for n in args.lessons.split(',')]
        if not numbers or any(n not in items for n in numbers) or len(numbers)!=len(set(numbers)):
            raise ValueError()
    except ValueError: p.error('Chi chap nhan --lessons 8 den 15, khong trung lap.')
    print('V15.9 - NEW HSK1 (Bai 8-15) / BAN CHEP TEACHER PHAI DOI CHIEU')
    for n in numbers:
        i=items[n]
        print(f"Bai {n}, PDF {i['pdf_page_range']}: "
              f"{len(i['vocabularies'])} tu, {len(i['proper_nouns'])} danh tu rieng, "
              f"3 bai khoa/{sum(len(s['lines']) for s in i['sections'])} luot thoai, "
              f"{len(i['grammar_points'])} ngu phap")
    if args.offline_check:
        print('OFFLINE CHECK DAT. KHONG DOC/GHI DATABASE.')
        return 0
    from scripts.hsk1_book_v155 import verify_pdf, student_history
    ok,msg=verify_pdf(args.pdf,EXPECTED_SHA)
    print(msg)
    if not ok:
        print('DUNG: Can PDF chinh xac da doi chieu SHA-256.')
        return 2
    if args.stage and args.confirm != CONFIRM:
        print('DUNG: --confirm '+CONFIRM)
        return 2

    from sqlalchemy import select
    from sqlalchemy.exc import IntegrityError
    from app.db.database import SessionLocal
    from app.models import Course,Lesson
    from app.models.hsk1_book_version import Hsk1BookVersion
    from app.services.hsk1_version_service import lesson_by_number, live_snapshot, digest, counts
    db=SessionLocal(); errors=0
    try:
        for n in numbers:
            try:
                item=items[n]
                lesson=lesson_by_number(db,n,lock=args.stage)
                snap=live_snapshot(db,lesson)
                live_sha=digest(snap)
                payload_sha=digest(item)
                history=student_history(db,lesson.id)
                already=db.scalar(select(Hsk1BookVersion).where(
                    Hsk1BookVersion.lesson_id==lesson.id,
                    Hsk1BookVersion.payload_sha256==payload_sha,
                    Hsk1BookVersion.base_snapshot_sha256==live_sha))
                print(f'Bai {n} / ID {lesson.id}: xuat ban={lesson.is_published}; '
                      f'hoc vien={history}; ban nhap trung={already.id if already else None}')
                if args.check: continue
                if already:
                    print(f'  DA CO: Ban nhap ID {already.id}, trang thai {already.status}. KHONG TAO TRUNG.')
                    db.rollback();continue
                v=Hsk1BookVersion(
                    lesson_id=lesson.id,source_pdf_sha256=EXPECTED_SHA,
                    payload_sha256=payload_sha,base_snapshot_sha256=live_sha,
                    base_snapshot=snap,proposed_content=item,status='staged')
                db.add(v)
                db.commit()
                print(f'  DA TAO BAN NHAP #{v.id}; KHONG SUA BAI DANG XUAT BAN/QUIZ/TIEN DO.')
            except (ValueError,IntegrityError) as exc:
                db.rollback();errors+=1;print(f'  CHAN BAI {n}: {exc}')
    finally:db.close()
    if args.check: print('CHECK CHI DOC. CHUA SUA DATABASE.')
    else:print('DA STAGE. Ban nhap chi cho Teacher xem; chua duoc duyet/phat hanh.')
    return 3 if errors else 0

if __name__=='__main__': raise SystemExit(main())
