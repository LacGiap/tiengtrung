"""Explicit textbook release / rollback. Never deletes or updates legacy learning rows."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models.hsk1_book_version import Hsk1BookVersion
from app.models.hsk1_book_release import Hsk1BookRelease, Hsk1BookReleaseAudit
from app.models.lesson import Lesson
from app.models.user import User
from app.services.hsk1_title_display_v1581 import book_title
from app.routers.teacher_materials import require_textbook_teacher
from app.routers.teacher_hsk1_versions import _source_ok
from app.services.hsk1_version_service import COURSE_CODE, digest, counts, live_snapshot
from app.services.hsk1_release_service import active_version_id

router = APIRouter(prefix='/teacher/hsk1-releases', tags=['Teacher - HSK1 textbook release V15.7'])


def _prepare(db, version_id, *, lock=False):
    query=select(Hsk1BookVersion).where(Hsk1BookVersion.id == version_id)
    if lock: query=query.with_for_update()
    version=db.scalar(query)
    if not version: raise HTTPException(404, 'Không tìm thấy phiên bản.')
    lq=select(Lesson).where(Lesson.id == version.lesson_id)
    if lock: lq=lq.with_for_update()
    lesson=db.scalar(lq)
    if not lesson or lesson.course.code != COURSE_CODE or lesson.lesson_number != version.proposed_content.get('lesson_number'):
        raise HTTPException(409, 'Phiên bản không thuộc khóa HSK 1 hợp lệ.')
    snap=live_snapshot(db,lesson)
    sha=digest(snap)
    current=active_version_id(db,lesson.id)
    reason=[]
    if not lesson.is_published: reason.append('Bài gốc chưa xuất bản.')
    if not lesson.course.is_active: reason.append('Khóa HSK 1 chưa kích hoạt.')
    if version.status != 'approved' or not version.reviewed_by_id: reason.append('Phiên bản chưa được Teacher đối chiếu.')
    if sha != version.base_snapshot_sha256: reason.append('Bài gốc đã thay đổi từ khi tạo bản nháp; cần đối chiếu lại.')
    if digest(version.proposed_content) != version.payload_sha256 or not _source_ok(version):
        reason.append('Nguồn học liệu/ nội dung bản nháp không còn khớp phiên bản được duyệt.')
    if current == version.id: reason.append('Phiên bản này đang được phát hành.')
    return version, lesson, snap, sha, current, reason


def _release_token(version_id, lesson_id, live_sha, current_id):
    return digest({'v157':'release','version_id':version_id,'lesson_id':lesson_id,
                   'current':current_id,'live_sha':live_sha})


def _revert_token(lesson_id, current_id, live_sha):
    return digest({'v157':'revert','lesson_id':lesson_id,'active':current_id,'live_sha':live_sha})


@router.get('')
def list_release_states(current_user:User=Depends(require_textbook_teacher), db:Session=Depends(get_db)):
    versions=db.scalars(select(Hsk1BookVersion).order_by(Hsk1BookVersion.id.desc())).all()
    result=[]
    for version in versions:
        _,lesson,_,_,current,reasons=_prepare(db,version.id)
        result.append({
            'version_id':version.id,'lesson_id':lesson.id,'lesson_number':lesson.lesson_number,
            'title':book_title(version.proposed_content), 'legacy_title':lesson.title, 'status':version.status, 'active_version_id':current,
            'ready':not reasons, 'reasons':reasons,
            'pdf_page_range':version.proposed_content.get('pdf_page_range', []),
            'counts':counts(version.proposed_content),
        })
    return {'versions':result,'warning':'Chỉ các bài đã Teacher đối chiếu mới được phát hành. Quiz/luyện nghe cũ không thuộc giáo trình.'}


@router.get('/versions/{version_id}/preview')
def preview(version_id:int,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    v,lesson,snap,sha,current,reasons=_prepare(db,version_id)
    from scripts.hsk1_book_v155 import student_history
    return {
        'version_id':v.id,'lesson_id':lesson.id,'lesson_number':lesson.lesson_number,
        'lesson_title':book_title(v.proposed_content),'legacy_lesson_title':lesson.title,'base_snapshot_sha256':v.base_snapshot_sha256,
        'live_snapshot_sha256':sha,'active_version_id':current,
        'ready':not reasons,'blocking_reasons':reasons,
        'legacy_quiz_count':len(snap['exercises']),
        'legacy_listening_count':len(snap['listening_exercises']),
        'learner_history':student_history(db,lesson.id),
        'source_exercises':v.proposed_content.get('source_exercises'),
        'unfinished_supplements':v.proposed_content.get('source_only_supplements',[]),
        'grammar_examples_need_pinyin_review':[
            g.get('title','') for g in v.proposed_content.get('grammar_points',[])
            if g.get('examples_require_pinyin_review')],
        'proposed_counts':counts(v.proposed_content),
        'book_pdf_pages':v.proposed_content.get('pdf_page_range'),
        'token':_release_token(v.id,lesson.id,sha,current),
        'notes':[
            'Phát hành chỉ chuyển con trỏ hiển thị nội dung sách; không ghi đè từ vựng, quiz, điểm hay tiến độ cũ.',
            'Quiz và luyện nghe cũ tiếp tục hoạt động nhưng được gắn nhãn luyện tập bổ trợ, chưa đối chiếu theo sách.',
            'Chỉ từ vựng, hội thoại và ngữ pháp đã duyệt được hiển thị theo giáo trình. Mục bổ trợ/bài tập chưa trích chưa được tuyên bố hoàn chỉnh.',
        ],
    }


class ReleaseRequest(BaseModel):
    token:str
    confirmed_review:bool
    confirmed_legacy_quiz:bool
    confirmed_progress:bool
    confirmed_incomplete_parts:bool


@router.post('/versions/{version_id}/activate')
def activate(version_id:int,payload:ReleaseRequest,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    if not all([payload.confirmed_review,payload.confirmed_legacy_quiz,
                payload.confirmed_progress,payload.confirmed_incomplete_parts]):
        raise HTTPException(400,'Teacher cần xác nhận đủ bốn điều kiện.')
    try:
        version,lesson,snap,sha,current,reasons=_prepare(db,version_id,lock=True)
        # Lock the lesson first (inside _prepare) to serialize operations for this lesson.
        if reasons: raise HTTPException(409,'Không thể phát hành: '+'; '.join(reasons))
        if payload.token != _release_token(version.id,lesson.id,sha,current):
            raise HTTPException(409,'Dữ liệu đã thay đổi; tải lại bản xem trước.')
        pointer=db.get(Hsk1BookRelease,lesson.id)
        if pointer is None:
            pointer=Hsk1BookRelease(lesson_id=lesson.id,version_id=version.id,updated_by_id=current_user.id)
            db.add(pointer)
        else:
            pointer.version_id=version.id
            pointer.updated_by_id=current_user.id
            pointer.updated_at=datetime.now(timezone.utc)
        db.add(Hsk1BookReleaseAudit(lesson_id=lesson.id,action='activate',
            previous_version_id=current,next_version_id=version.id,
            actor_id=current_user.id,legacy_snapshot_sha256=sha,
            note={'quiz_unchanged':True,'progress_unchanged':True,'source_pdf':version.source_pdf_sha256,
                  'partial_textbook_content':True}))
        db.commit()
        return {'status':'activated','lesson_id':lesson.id,'active_version_id':version.id,
                'legacy_content_changed':False,'quiz_changed':False,'student_history_changed':False}
    except Exception:
        db.rollback();raise


@router.get('/lessons/{lesson_id}/revert-preview')
def revert_preview(lesson_id:int,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    lesson=db.get(Lesson,lesson_id)
    if not lesson or lesson.course.code!=COURSE_CODE: raise HTTPException(404,'Không tìm thấy bài HSK 1.')
    current=active_version_id(db,lesson_id)
    sha=digest(live_snapshot(db,lesson))
    return {'lesson_id':lesson_id,'active_version_id':current,
            'token':_revert_token(lesson_id,current,sha) if current else None,
            'warning':'Quay về nội dung cũ, KHÔNG xóa bản nháp, bài tập hoặc tiến độ.'}


class RevertRequest(BaseModel):
    token:str
    confirmed_revert:bool


@router.post('/lessons/{lesson_id}/revert')
def revert(lesson_id:int,payload:RevertRequest,current_user:User=Depends(require_textbook_teacher),db:Session=Depends(get_db)):
    if not payload.confirmed_revert: raise HTTPException(400,'Chưa xác nhận trở về phiên bản cũ.')
    try:
        lesson=db.scalar(select(Lesson).where(Lesson.id==lesson_id).with_for_update())
        if not lesson or lesson.course.code!=COURSE_CODE: raise HTTPException(404,'Không tìm thấy bài HSK 1.')
        row=db.get(Hsk1BookRelease,lesson_id)
        if not row or row.version_id is None: raise HTTPException(409,'Bài đang hiển thị nội dung cũ.')
        sha=digest(live_snapshot(db,lesson))
        current=row.version_id
        if payload.token!=_revert_token(lesson_id,current,sha):
            raise HTTPException(409,'Bản xem trước đã thay đổi. Hãy tải lại.')
        row.version_id=None
        row.updated_by_id=current_user.id
        row.updated_at=datetime.now(timezone.utc)
        db.add(Hsk1BookReleaseAudit(lesson_id=lesson_id,action='revert',
            previous_version_id=current,next_version_id=None,
            actor_id=current_user.id,legacy_snapshot_sha256=sha,
            note={'quiz_unchanged':True,'progress_unchanged':True}))
        db.commit()
        return {'status':'reverted','lesson_id':lesson_id,'active_version_id':None,
                'legacy_content_changed':False,'quiz_changed':False,'student_history_changed':False}
    except Exception:
        db.rollback();raise
