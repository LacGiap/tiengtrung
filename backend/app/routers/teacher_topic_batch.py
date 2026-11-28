"""V15.2: Teacher-reviewed batch publishing of six speaking-topic courses.

The existing per-lesson validator (_review) is the single source of truth.
There is NO automatic approval; all requests require explicit confirmations.
A course remains inactive after publication until the separate activation step.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.lesson_publication_audit import LessonPublicationAudit
from app.models.topic_course_activation_audit import TopicCourseActivationAudit
from app.models.user import User
from app.routers.teacher_materials import require_textbook_teacher
from app.routers.teacher_publication import _review
from app.services.topic_v15_service import CODES

router = APIRouter(prefix='/teacher/topic-batch', tags=['Teacher - Duyệt chủ đề hàng loạt V15.2'])


class PublishItem(BaseModel):
    lesson_id: int = Field(gt=0)
    review_token: str = Field(min_length=64, max_length=64, pattern=r'^[0-9a-f]{64}$')


class PublishBatch(BaseModel):
    course_code: str
    items: list[PublishItem] = Field(min_length=1, max_length=10)
    confirmed_source: bool
    confirmed_hanzi_pinyin_vi: bool
    confirmed_activities: bool
    confirmed_publish: bool
    confirmation: str = Field(max_length=40)


class ActivateCourse(BaseModel):
    confirmation: str = Field(max_length=70)


def _topic_course(db: Session, code: str, *, lock: bool = False) -> Course:
    if code not in CODES:
        raise HTTPException(404, 'Chỉ hỗ trợ sáu khóa giao tiếp theo chủ đề đã đăng ký.')
    q = select(Course).where(Course.code == code)
    if lock:
        q = q.with_for_update()
    course = db.scalar(q)
    if course is None:
        raise HTTPException(404, 'Chưa tìm thấy khóa chủ đề này trong database.')
    return course


def _course_counts(db: Session, course: Course) -> tuple[int, int]:
    total = int(db.scalar(select(func.count()).select_from(Lesson).where(Lesson.course_id == course.id)) or 0)
    published = int(db.scalar(select(func.count()).select_from(Lesson).where(
        Lesson.course_id == course.id, Lesson.is_published.is_(True))) or 0)
    return total, published


@router.get('/review')
def review_topic_courses(
    course_code: str | None = Query(default=None),
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    """Read-only; never modifies a lesson or auto-confirms any checklist item."""
    if course_code is not None and course_code not in CODES:
        raise HTTPException(400, 'Mã khóa không thuộc sáu khóa chủ đề.')
    courses = db.scalars(select(Course).where(
        Course.code.in_(sorted(CODES) if course_code is None else [course_code])
    ).order_by(Course.title)).all()
    out_courses = []
    out_lessons = []
    for course in courses:
        total, published = _course_counts(db, course)
        out_courses.append({
            'id': course.id, 'code': course.code, 'title': course.title,
            'is_active': bool(course.is_active), 'lessons': total, 'published': published,
        })
        entries = db.scalars(select(Lesson).where(Lesson.course_id == course.id)
            .order_by(Lesson.lesson_number, Lesson.id)).all()
        for lesson in entries:
            _, _, result = _review(db, lesson.id)
            out_lessons.append({
                'id': lesson.id, 'course_id': course.id, 'course_code': course.code,
                'lesson_number': lesson.lesson_number, 'title': lesson.title,
                'is_published': bool(lesson.is_published),
                'can_publish': bool(result['can_publish']),
                'review_token': result['review_token'],
                'checks': result['checks'], 'counts': result['counts'],
                'source_mode': result['review_mode'],
                'grammar_required': result['grammar_required'],
            })
    return {
        'courses': out_courses, 'lessons': out_lessons,
        'notice': 'Chỉ Teacher có quyền duyệt. Các bài chưa đạt vẫn giữ nguyên nháp. '
                  'Xuất bản bài không tự kích hoạt khóa học.',
    }


@router.post('/publish')
def publish_topic_batch(
    payload: PublishBatch,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    """Publish eligible selected lessons only, each with a separate commit/audit.

    One failure does not roll back already published independent lessons.
    Results identify both successes and failures, never promise all-or-nothing.
    """
    course = _topic_course(db, payload.course_code)
    ids = [item.lesson_id for item in payload.items]
    if len(ids) != len(set(ids)):
        raise HTTPException(400, 'Danh sách có bài trùng lặp.')
    if not all([payload.confirmed_source, payload.confirmed_hanzi_pinyin_vi,
                payload.confirmed_activities, payload.confirmed_publish]):
        raise HTTPException(400, 'Teacher cần tích đủ các xác nhận kiểm duyệt.')
    if payload.confirmation != f'XUAT BAN {len(ids)} BAI':
        raise HTTPException(400, f'Cần nhập chính xác: XUAT BAN {len(ids)} BAI')

    # Reject wrong-course items BEFORE writing anything, even if ID is valid.
    for lesson_id in ids:
        target = db.get(Lesson, lesson_id)
        if target is None or target.course_id != course.id:
            raise HTTPException(400, f'Bài ID {lesson_id} không thuộc khóa {course.code}.')

    results = []
    for item in payload.items:
        try:
            lesson, current_course, review = _review(db, item.lesson_id, lock=True)
            if current_course.id != course.id:
                raise ValueError('Bài đã chuyển sang khóa khác.')
            if item.review_token != review['review_token']:
                raise ValueError('Học liệu đã thay đổi sau khi xem trước; cần làm mới.')
            if not review['can_publish']:
                missing = [x['label'] for x in review['checks'] if not x['ok']]
                raise ValueError('Chưa đạt: ' + ', '.join(missing))
            lesson.is_published = True
            db.add(LessonPublicationAudit(
                lesson_id=lesson.id, published_by_id=current_user.id,
                content_sha256=review['review_token'],
                checklist={
                    'all_book_pages': True, 'hanzi_pinyin_vi': True,
                    'activities': True, 'explicit_publish': True,
                    'source_mode': review['review_mode'], 'batch_mode': 'V15.2',
                },
                content_counts=review['counts'],
            ))
            db.commit()
            results.append({'lesson_id': item.lesson_id, 'status': 'published', 'message': 'Đã xuất bản.'})
        except ValueError as exc:
            db.rollback()
            results.append({'lesson_id': item.lesson_id, 'status': 'blocked', 'message': str(exc)})
        except IntegrityError:
            db.rollback()
            results.append({'lesson_id': item.lesson_id, 'status': 'blocked',
                            'message': 'Đã có nhật ký xuất bản hoặc bài được xử lý đồng thời; hãy tải lại.'})
        except Exception:
            db.rollback()
            raise
    return {
        'course_code': course.code, 'published': sum(x['status'] == 'published' for x in results),
        'blocked': sum(x['status'] == 'blocked' for x in results),
        'results': results,
        'course_is_active': bool(db.get(Course, course.id).is_active),
        'notice': 'Không kích hoạt khóa học tự động. Bài bị chặn vẫn là bản nháp.',
    }


@router.post('/courses/{course_code}/activate')
def activate_topic_course(
    course_code: str, payload: ActivateCourse,
    current_user: User = Depends(require_textbook_teacher),
    db: Session = Depends(get_db),
):
    """Separately authorized course activation, with a durable audit record."""
    course = _topic_course(db, course_code, lock=True)
    expected = f'KICH HOAT {course.code}'
    if payload.confirmation != expected:
        raise HTTPException(400, f'Cần nhập chính xác: {expected}')
    if course.is_active:
        return {'status': 'already_active', 'course_code': course.code,
                'message': 'Khóa này đã được kích hoạt; không có thay đổi.'}
    _, published = _course_counts(db, course)
    if published < 1:
        raise HTTPException(409, 'Khóa chưa có bài nào được Teacher xuất bản.')
    try:
        db.add(TopicCourseActivationAudit(
            course_id=course.id, activated_by_id=current_user.id,
            published_count=published, confirmation=expected,
        ))
        course.is_active = True
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {'status': 'activated', 'course_code': course.code,
            'published_lessons': published,
            'message': 'Đã kích hoạt khóa. Chỉ các bài được xuất bản mới mở cho học viên.'}
