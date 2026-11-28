"""Only the active, reviewed book transcription is visible to learners."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.core.auth import get_current_user
from app.db.database import get_db
from app.models.lesson import Lesson
from app.models.course import Course
from app.models.user import User
from app.services.hsk1_release_service import active_version,student_overlay

router=APIRouter(prefix='/learning',tags=['Student - active HSK1 textbook V15.7'])


@router.get('/lessons/{lesson_id}/book-content')
def get_active_book_content(lesson_id:int,current_user:User=Depends(get_current_user),db:Session=Depends(get_db)):
    lesson=db.get(Lesson,lesson_id)
    course=db.get(Course,lesson.course_id) if lesson else None
    role=str(getattr(current_user.role,'value',current_user.role) or 'student').lower()
    if not lesson or not course or (role not in {'teacher','admin'} and (not course.is_active or not lesson.is_published)):
        raise HTTPException(404,'Không tìm thấy bài học được xuất bản.')
    version=active_version(db,lesson)
    if version is None:
        return {'active':False, 'lesson_id':lesson_id}
    return student_overlay(lesson,version)
