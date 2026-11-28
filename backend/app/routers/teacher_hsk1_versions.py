"""Teacher-only comparison and approval of immutable NEW HSK1 candidates.

No endpoint in this router edits lesson content, publication, learner history,
or quizzes. Approval only certifies human review of the staged candidate.
"""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models.hsk1_book_version import Hsk1BookVersion
from app.models.lesson import Lesson
from app.models.user import User
from app.services.hsk1_title_display_v1581 import book_title
from app.routers.teacher_materials import require_textbook_teacher
from app.services.hsk1_version_service import (
    COURSE_CODE, digest, counts, diff, live_snapshot,
    review_token,
)

router=APIRouter(prefix='/teacher/hsk1-book-versions',tags=['Teacher - HSK1 versions V15.6'])


def _source_ok(version):
    # V15.8 checks the V15.5 source for Bài 1-3 and V15.8 for Bài 4-7.
    # Both are bound to the SHA-256 of the exact PDF supplied by Teacher.
    from app.services.hsk1_source_registry_v158 import source_ok
    return source_ok(version)


def _lesson(db, version, lock=False):
    q=select(Lesson).where(Lesson.id==version.lesson_id)
    if lock:q=q.with_for_update()
    lesson=db.scalar(q)
    if not lesson or lesson.course.code!=COURSE_CODE or lesson.lesson_number != version.proposed_content['lesson_number']:
        raise HTTPException(409,'Bản nháp không còn liên kết với bài HSK 1 hợp lệ.')
    return lesson


def _summary(db,version):
    lesson=_lesson(db,version)
    from scripts.hsk1_book_v155 import student_history
    history=student_history(db,lesson.id)
    before=live_snapshot(db,lesson)
    sha=digest(before)
    stale=sha!=version.base_snapshot_sha256
    return {
       'id':version.id,'lesson_id':lesson.id,'lesson_number':lesson.lesson_number,
       'lesson_title':book_title(version.proposed_content),'legacy_lesson_title':lesson.title,'status':version.status,'published':lesson.is_published,
       'source_pdf_page_range':version.proposed_content['pdf_page_range'],
       'candidate_counts':counts(version.proposed_content),
       'current_counts':counts(before),'stale':stale,
       'source_verified':_source_ok(version),
       'teacher_reviewed':bool(version.reviewed_by_id),
       'reviewed_at':version.reviewed_at.isoformat() if version.reviewed_at else None,
       'learning_history':history,
       'read_only':True,
    }


@router.get('')
def list_versions(current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    rows=db.scalars(select(Hsk1BookVersion).order_by(Hsk1BookVersion.id.desc())).all()
    return {'course_code':COURSE_CODE,'versions':[_summary(db,v) for v in rows],
            'note':'Bản nháp có phiên bản KHÔNG thay dữ liệu bài đang xuất bản. Bài 1 vẫn giữ tiến độ.'}


@router.get('/{version_id}')
def get_version(version_id:int,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    version=db.get(Hsk1BookVersion,version_id)
    if not version:raise HTTPException(404,'Không tìm thấy phiên bản.')
    summary=_summary(db,version)
    current=live_snapshot(db,_lesson(db,version))
    # Teacher can compare EVERY old/new line; never shown to students.
    return {**summary,'changes':diff(current,version.proposed_content),
            'source_title':'Giáo trình NEW HSK 1 – 新HSK教程1',
            'source_pdf_sha256':version.source_pdf_sha256,
            'review_token':review_token(version,digest(current)),
            'warnings':[
               'Bản scan cần Teacher đối chiếu chữ Hán, Pinyin, dịch nghĩa theo từng trang.',
               'Các câu hỏi chưa có đáp án sách gốc đã xác minh; không tạo đáp án tự suy đoán.',
               'Duyệt phiên bản KHÔNG xuất bản và KHÔNG thay dữ liệu đang học.',
            ]}


class ApproveVersionRequest(BaseModel):
    review_token:str
    confirmed_pdf_pages:bool
    confirmed_hanzi_pinyin_vi:bool
    confirmed_non_book_exercises:bool
    confirmed_no_activation:bool


@router.post('/{version_id}/approve')
def approve_version(version_id:int,payload:ApproveVersionRequest,
                    current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    if not all([payload.confirmed_pdf_pages,payload.confirmed_hanzi_pinyin_vi,
                payload.confirmed_non_book_exercises,payload.confirmed_no_activation]):
        raise HTTPException(400,'Teacher phải xác nhận đủ bốn nội dung trước khi duyệt.')
    try:
        version=db.scalar(select(Hsk1BookVersion).where(Hsk1BookVersion.id==version_id).with_for_update())
        if not version:raise HTTPException(404,'Không tìm thấy phiên bản.')
        if version.status!='staged':raise HTTPException(409,'Phiên bản không còn ở trạng thái chờ duyệt.')
        lesson=_lesson(db,version,lock=True)
        current=live_snapshot(db,lesson)
        sha=digest(current)
        if sha!=version.base_snapshot_sha256:
            raise HTTPException(409,'Bài học thực tế đã thay đổi sau khi tạo bản nháp; không thể duyệt bản cũ.')
        if not _source_ok(version):
            raise HTTPException(409,'Học liệu nguồn trên máy chủ đã khác khi tạo phiên bản.')
        if payload.review_token != review_token(version,sha):
            raise HTTPException(409,'Mã xem trước đã cũ; hãy tải lại trang và đối chiếu.')
        version.status='approved'
        version.reviewed_by_id=current_user.id
        version.reviewed_at=datetime.now(timezone.utc)
        db.commit()
        return {'status':'approved','version_id':version.id,
                'lesson_id':lesson.id,'live_lesson_changed':False,
                'notice':'Đã duyệt bản nháp nguồn. Bài đang xuất bản, quiz và tiến độ học viên KHÔNG thay đổi.'}
    except Exception:
        db.rollback()
        raise
