"""Student-owned path, course recommendations and truthful learning statistics.

Never reveal draft lesson details. Changes to a path never delete historical progress.
"""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.models.user import User
from app.models.user_profile import UserProfile
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_vocabulary_review import UserVocabularyReview
from app.models.user_learning_path import UserLearningPath
from app.services.hsk1_title_display_v1581 import public_lesson_title

router = APIRouter(prefix='/learning-path', tags=['Lộ trình cá nhân hóa V16'])

GOALS = {'work', 'hsk', 'travel', 'daily'}
LEVELS = {'zero', 'pinyin', 'hsk12', 'hsk3plus'}
SKILLS = {'listening', 'speaking', 'vocabulary', 'writing', 'typing'}
DEADLINES = {'1m', '3m', 'flexible'}
TOPICS = {'office', 'factory', 'logistics', 'business', 'hospitality', 'tourism', 'hsk'}
TOPIC_COURSES = {
    'office': 'CD_VANPHONG_26', 'factory': 'CD_NHAMAY_26',
    'logistics': 'CD_KHOVAN_26', 'business': 'CD_KINHDOANH_26',
    'hospitality': 'CD_NHAHANG_26', 'tourism': 'CD_DULICH_26',
}
MAIN_HSK = 'HSK1_ED_2026'
SECOND_HSK = 'HSK2_2026'


class Survey(BaseModel):
    goal: Literal['work', 'hsk', 'travel', 'daily']
    level: Literal['zero', 'pinyin', 'hsk12', 'hsk3plus']
    skills: list[Literal['listening', 'speaking', 'vocabulary', 'writing', 'typing']] = Field(min_length=1, max_length=2)
    daily_minutes: Literal[5, 10, 20, 30]
    deadline: Literal['1m', '3m', 'flexible']
    topic: Literal['office', 'factory', 'logistics', 'business', 'hospitality', 'tourism', 'hsk']

    @model_validator(mode='after')
    def unique_skills(self):
        if len(set(self.skills)) != len(self.skills):
            raise ValueError('Không chọn trùng kỹ năng')
        return self


class UserEdit(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    occupation: str = Field(default='', max_length=100)


def _load_plan(db, user_id):
    return db.get(UserLearningPath, user_id)


def _baseline_survey(profile):
    if profile is None:
        return None
    goal = {'Thi HSK': 'hsk', 'Du lịch': 'travel', 'Công việc': 'work', 'Giao tiếp': 'daily'}.get(profile.learning_goal, 'daily')
    level = 'zero' if profile.current_level in (None, 'HSK1') else 'hsk12'
    focus = profile.main_focus if profile.main_focus in SKILLS else 'speaking'
    minutes = min((5, 10, 20, 30), key=lambda v: abs(v - (profile.daily_minutes or 20)))
    return {'goal': goal, 'level': level, 'skills': [focus], 'daily_minutes': minutes,
            'deadline': 'flexible', 'topic': 'tourism' if goal == 'travel' else 'hsk'}


def _course_codes(answers, has_hsk2: bool = False):
    """Rule-based, stable ordering including HSK1 and active HSK2."""
    hsk_chain = [MAIN_HSK, SECOND_HSK] if has_hsk2 else [MAIN_HSK]
    if not answers:
        return hsk_chain
    topic = answers.get('topic', 'hsk')
    goal = answers.get('goal')
    level = answers.get('level')
    code = TOPIC_COURSES.get(topic)
    if goal == 'travel' and topic == 'hsk':
        code = TOPIC_COURSES['tourism']
    if level in {'hsk12', 'hsk3plus'} and has_hsk2:
        hsk_chain = [SECOND_HSK, MAIN_HSK]
    if code and level in {'hsk12', 'hsk3plus'} and goal != 'hsk':
        return [code] + hsk_chain
    return hsk_chain + ([code] if code else [])


def _snapshot(db, user_id, answers):
    has_hsk2 = bool(
        db.scalar(
            select(func.count())
            .select_from(Lesson)
            .join(Course, Lesson.course_id == Course.id)
            .where(Course.is_active.is_(True), Lesson.is_published.is_(True), Course.code == SECOND_HSK)
        )
        or 0
    )
    requested = _course_codes(answers, has_hsk2=has_hsk2)
    courses = db.scalars(select(Course).where(Course.code.in_(requested))).all()
    by_code = {c.code: c for c in courses}
    course_ids = [c.id for c in courses if c.is_active]
    lessons = db.scalars(select(Lesson).where(Lesson.course_id.in_(course_ids), Lesson.is_published.is_(True))
                         .order_by(Lesson.course_id, Lesson.lesson_number)).all() if course_ids else []
    lesson_ids = {lesson.id for lesson in lessons}
    progress = db.scalars(select(UserLessonProgress).where(UserLessonProgress.user_id == user_id)).all()
    by_progress = {p.lesson_id: p for p in progress}
    rows = defaultdict(list)
    for lesson in lessons:
        p = by_progress.get(lesson.id)
        rows[lesson.course_id].append({
            'id': lesson.id, 'lesson_number': lesson.lesson_number, 'title': public_lesson_title(db, lesson) if by_code.get(MAIN_HSK) and lesson.course_id == by_code[MAIN_HSK].id else lesson.title,
            'objective': lesson.objective, 'estimated_minutes': lesson.estimated_minutes,
            'progress_percent': min(100, max(0, p.progress_percent or 0)) if p else 0,
            'completed': bool(p and (p.status == 'completed' or (p.progress_percent or 0) >= 100)),
        })
    output = []
    for code in requested:
        course = by_code.get(code)
        if not course:
            output.append({'code': code, 'title': 'NEW HSK 1' if code == MAIN_HSK else 'Khóa chủ đề',
                           'available': False, 'total_lessons': 0, 'lessons': [], 'completed': 0, 'published': 0})
            continue
        active_lessons = rows[course.id] if course.is_active else []
        output.append({
            'id': course.id, 'code': code, 'title': course.title, 'description': course.description,
            'available': bool(course.is_active), 'total_lessons': course.total_lessons,
            'published': len(active_lessons), 'completed': sum(x['completed'] for x in active_lessons),
            'lessons': active_lessons,
        })
    distinct_completed = {p.lesson_id for p in progress if p.lesson_id in lesson_ids and (p.status == 'completed' or (p.progress_percent or 0) >= 100)}
    next_lesson = next((lesson for item in output if item['available'] for lesson in item['lessons'] if not lesson['completed']), None)
    # Streak is derived from real completions; no fabricated time-studied or badges.
    completion_days = set()
    for p in progress:
        if p.lesson_id in lesson_ids and p.completed_at and p.lesson_id in distinct_completed:
            d = p.completed_at.date()
            completion_days.add(d)
    today = datetime.now(timezone.utc).date()
    d = today if today in completion_days else today - timedelta(days=1)
    streak = 0
    while d in completion_days:
        streak += 1
        d -= timedelta(days=1)
    saved_words = db.scalar(select(func.count()).select_from(UserVocabularyReview).where(UserVocabularyReview.user_id == user_id)) or 0
    deadline = (answers or {}).get('deadline', 'flexible')
    days_per_week = {'1m': 6, '3m': 5, 'flexible': 4}.get(deadline, 4)
    per_day = (answers or {}).get('daily_minutes', 20)
    skill = (answers or {}).get('skills', ['speaking'])
    return {'courses': output, 'next_lesson': next_lesson,
            'recommendation': {'days_per_week': days_per_week, 'minutes_per_day': per_day,
                               'minutes_per_week': days_per_week * per_day,
                               'skills': skill, 'method': 'Quy tắc dựa trên khảo sát và bài đã xuất bản'},
            'stats': {'completed_lessons': len(distinct_completed), 'saved_words': saved_words,
                      'streak_days': streak, 'study_minutes': None},
            'hsk2_available': bool(db.scalar(select(func.count()).select_from(Lesson).join(Course, Lesson.course_id == Course.id).where(Course.is_active.is_(True), Lesson.is_published.is_(True), Course.code.like('HSK2%'))) or 0),
            'notice': 'Chỉ bài đã được Teacher xuất bản trong khóa đang kích hoạt mới được mở.'}


@router.get('/me')
def my_path(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = _load_plan(db, current_user.id)
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    answers = row.answers if row and row.answers else _baseline_survey(profile)
    return {'account': {'id': current_user.id, 'full_name': current_user.full_name,
                        'email': current_user.email, 'occupation': row.occupation if row else ''},
            'survey_completed': bool(row and row.answers), 'answers': answers,
            'legacy_profile': {'daily_minutes': profile.daily_minutes, 'current_level': profile.current_level,
                               'learning_goal': profile.learning_goal} if profile else None,
            **_snapshot(db, current_user.id, answers)}


@router.put('/me')
def save_path(data: Survey, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    payload = data.model_dump()
    row = _load_plan(db, current_user.id)
    if not row:
        row = UserLearningPath(user_id=current_user.id, answers=payload)
        db.add(row)
    else:
        row.answers = payload
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == current_user.id))
    goal_map = {'work': 'Công việc', 'hsk': 'Thi HSK', 'travel': 'Du lịch', 'daily': 'Giao tiếp'}
    level_map = {'zero': 'HSK1', 'pinyin': 'HSK1', 'hsk12': 'HSK2', 'hsk3plus': 'HSK3'}
    if profile is None:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)
    profile.current_level = level_map[data.level]
    profile.target_level = {'zero': 'HSK1', 'pinyin': 'HSK1', 'hsk12': 'HSK2', 'hsk3plus': 'HSK4'}[data.level]
    profile.learning_goal = goal_map[data.goal]
    profile.daily_minutes = data.daily_minutes
    profile.main_focus = data.skills[0]
    db.commit()
    return my_path(current_user=current_user, db=db)


@router.patch('/account')
def edit_account(data: UserEdit, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    name = data.full_name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail='Tên hiển thị cần ít nhất 2 ký tự.')
    current_user.full_name = name
    row = _load_plan(db, current_user.id)
    if row is None:
        row = UserLearningPath(user_id=current_user.id, answers={})
        db.add(row)
    row.occupation = data.occupation.strip()
    db.commit()
    return {'full_name': name, 'occupation': row.occupation}
