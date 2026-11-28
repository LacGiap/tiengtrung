"""V15.6: stage textbook candidate independently of already-published lessons.

Must provide EXACT source PDF; does not import AI or modify live lesson content.
"""
from __future__ import annotations
import argparse
from pathlib import Path
import sys

BACKEND=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BACKEND))
from hsk1_book_v155 import load_data, verify_pdf


def main():
    p=argparse.ArgumentParser(description='Stage HSK1 book candidate without modifying live lesson data')
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument('--check',action='store_true')
    group.add_argument('--stage',action='store_true')
    p.add_argument('--lessons',default='1,2,3')
    p.add_argument('--pdf',required=True)
    p.add_argument('--confirm',default='')
    args=p.parse_args()
    all_data=load_data()
    items={it['lesson_number']:it for it in all_data['lessons']}
    try:
        numbers=[int(x.strip()) for x in args.lessons.split(',')]
        if not numbers or len(set(numbers))!=len(numbers) or any(x not in items for x in numbers):raise ValueError()
    except ValueError:
        p.error('Chỉ chọn các Bài 1, 2, 3, không trùng.')
    ok,msg=verify_pdf(args.pdf,all_data['metadata']['source_pdf_sha256'])
    print(msg)
    if not ok:return 2
    if args.stage and args.confirm!='TAO_BAN_NHAP_HSK1_V156':
        print('DUNG: Phải nhập --confirm TAO_BAN_NHAP_HSK1_V156')
        return 2
    from sqlalchemy import select
    from sqlalchemy.exc import IntegrityError
    from app.db.database import SessionLocal
    from app.models.hsk1_book_version import Hsk1BookVersion
    from app.models import Course,Lesson  # ensure models are registered
    from app.services.hsk1_version_service import lesson_by_number,live_snapshot,digest,counts
    from hsk1_book_v155 import student_history
    db=SessionLocal();errors=0
    try:
        for n in numbers:
            try:
                item=items[n]
                lesson=lesson_by_number(db,n,lock=args.stage)
                snap=live_snapshot(db,lesson)
                sha=digest(snap); payload_sha=digest(item)
                history=student_history(db,lesson.id)
                existing=db.scalar(select(Hsk1BookVersion).where(
                    Hsk1BookVersion.lesson_id==lesson.id,
                    Hsk1BookVersion.payload_sha256==payload_sha,
                    Hsk1BookVersion.base_snapshot_sha256==sha))
                print(f'Bài {n}, ID {lesson.id}: {counts(item)}; da xuat ban={bool(lesson.is_published)}; '
                      f'lich su hoc={history}; ban nhap da co={bool(existing)}')
                if args.check:continue
                if existing:
                    print(f'  BO QUA: Da co phien ban ID {existing.id}; trang thai {existing.status}.')
                    continue
                stage=Hsk1BookVersion(lesson_id=lesson.id,source_pdf_sha256=all_data['metadata']['source_pdf_sha256'],
                    payload_sha256=payload_sha,base_snapshot_sha256=sha,base_snapshot=snap,
                    proposed_content=item,status='staged')
                db.add(stage);db.commit()
                print(f'  DA TAO BAN NHAP ID {stage.id}; LIVE KHONG THAY DOI.')
            except (ValueError,IntegrityError) as exc:
                db.rollback();print(f'  LOI BAI {n}: {exc}');errors+=1
    finally:db.close()
    if args.check:print('CHECK CHI DOC. KHONG SUA DATABASE.')
    else: print('HOAN TAT TAO BAN NHAP. BAI XUAT BAN / QUIZ / TIEN DO VAN NGUYEN.')
    return 3 if errors else 0

if __name__=='__main__':raise SystemExit(main())
