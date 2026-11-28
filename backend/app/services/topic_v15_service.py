"""V15.1: incremental, explicit Teacher-controlled expansion of six topic courses.

Never overwrites existing words, dialogues, exercises, lesson IDs or student data.
No implicit publication, unpublishing, course activation, or reset of progress.
"""
import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.exercise import Exercise
from app.models.lesson import Lesson
from app.models.lesson_content import LessonSection, LessonSectionLine
from app.models.vocabulary import Vocabulary
from app.models.quiz_history import QuizAttempt
from app.models.user_lesson_progress import UserLessonProgress
from app.models.user_lesson_section_progress import UserLessonSectionProgress
from app.models.listening import UserListeningResult
from app.models.learning_event import LearningEvent
from app.models.user_vocabulary_review import UserVocabularyReview

DATA = Path(__file__).resolve().parents[2] / 'data' / 'topic_v15_1.json'
CODES = {
    'CD_VANPHONG_26', 'CD_NHAMAY_26', 'CD_KHOVAN_26',
    'CD_KINHDOANH_26', 'CD_NHAHANG_26', 'CD_DULICH_26',
}


def read_source():
    raw = json.loads(DATA.read_text(encoding='utf-8'))
    lessons = raw.get('lessons', [])
    if len(lessons) != 60:
        raise ValueError('Học liệu V15 không đủ 60 bài (30 bổ sung + 30 bài mới).')
    keys = [(row['course_code'], row['lesson_number']) for row in lessons]
    if len(set(keys)) != 60 or set(k for k, _ in keys) != CODES:
        raise ValueError('Trùng bài hoặc sai mã khóa trong học liệu V15.')
    for code in CODES:
        if {n for c, n in keys if c == code} != set(range(1, 11)):
            raise ValueError(f'{code}: phải có bài 1–10.')
    for row in lessons:
        expected = 4 if row['kind'] == 'supplement' else 9
        if len(row['vocabulary']) != expected or (row['lesson_number'] <= 5) != (row['kind'] == 'supplement'):
            raise ValueError('Sai số từ hoặc loại bài trong bộ dữ liệu.')
        hanzi = [w['hanzi'].strip() for w in row['vocabulary']]
        if len(set(hanzi)) != len(hanzi):
            raise ValueError(f'Từ trùng tại {row["course_code"]} bài {row["lesson_number"]}.')
        if any(not all(w.get(t, '').strip() for t in ('hanzi', 'pinyin', 'meaning_vi')) for w in row['vocabulary']):
            raise ValueError('Từ mới thiếu chữ Hán, Pinyin hoặc nghĩa.')
        if row['kind'] == 'new_lesson':
            if not row.get('dialogue') or not row.get('quiz_seed'):
                raise ValueError('Bài mới thiếu hội thoại hoặc bài luyện.')
            for q in row['quiz_seed']:
                if len(set(q['options'])) != 4 or q['correct_answer'] not in q['options']:
                    raise ValueError('Bài tập trắc nghiệm không hợp lệ.')
    return lessons


def count(db: Session, table, *clauses):
    return int(db.scalar(select(func.count()).select_from(table).where(*clauses)) or 0)


def student_history(db: Session, lesson_id: int):
    """Conservative check; any student record blocks lesson vocabulary updates."""
    history = {
        'lesson_progress': count(db, UserLessonProgress, UserLessonProgress.lesson_id == lesson_id),
        'section_progress': count(db, UserLessonSectionProgress, UserLessonSectionProgress.lesson_id == lesson_id),
        'quiz_attempts': count(db, QuizAttempt, QuizAttempt.lesson_id == lesson_id),
        'listening_results': count(db, UserListeningResult, UserListeningResult.lesson_id == lesson_id),
        'learning_events': count(db, LearningEvent, LearningEvent.lesson_id == lesson_id),
        'vocabulary_reviews': count(db, UserVocabularyReview, UserVocabularyReview.vocabulary_id.in_(
            select(Vocabulary.id).where(Vocabulary.lesson_id == lesson_id))),
    }
    return history


def _catalog_state(db: Session):
    courses = {c.code: c for c in db.scalars(select(Course).where(Course.code.in_(CODES))).all()}
    existing = { (l.course_id,l.lesson_number): l for l in db.scalars(
        select(Lesson).where(Lesson.course_id.in_([c.id for c in courses.values()]))).all() } if courses else {}
    return courses, existing


def preview(db: Session):
    lessons = read_source()
    courses, existing = _catalog_state(db)
    result = []
    for row in lessons:
        c = courses.get(row['course_code'])
        l = existing.get((c.id, row['lesson_number'])) if c else None
        n = count(db, Vocabulary, Vocabulary.lesson_id == l.id) if l else 0
        if not c:
            status = 'missing_course'
        elif row['kind'] == 'new_lesson':
            status = 'already_exists' if l else 'create_draft'
        elif not l:
            status = 'missing_lesson'
        elif n >= 9:
            status = 'already_sufficient'
        elif l.title != row['source_title']:
            status = 'title_mismatch'
        else:
            status = 'needs_review' if l.is_published else 'can_supplement'
        result.append({
            'course_code': row['course_code'], 'lesson_number': row['lesson_number'],
            'lesson_id': l.id if l else None,
            'title': l.title if l else row.get('title',row.get('source_title','')),
            'status': status, 'current_vocabulary': n,
            'target_vocabulary': 9, 'proposed_words': row['vocabulary'],
            'is_published': bool(l.is_published) if l else False,
            'kind': row['kind'],
        })
    return {
        'data_version': '15.1.0', 'courses_detected': len(courses), 'items': result,
        'summary': {
            'create_draft': sum(x['status']=='create_draft' for x in result),
            'already_exists': sum(x['status']=='already_exists' for x in result),
            'can_supplement': sum(x['status']=='can_supplement' for x in result),
            'needs_review': sum(x['status']=='needs_review' for x in result),
            'blocked_or_other': sum(x['status'] in ('missing_course','missing_lesson','title_mismatch') for x in result),
        },
        'notice': 'Chỉ Teacher mới nhập được. Không tự xuất bản/đặt lại tiến độ; bài cũ giữ nguyên ID.',
    }


def import_new_drafts(db: Session):
    courses, existing = _catalog_state(db)
    if set(courses) != CODES:
        raise ValueError('Chưa đủ 6 khóa chủ đề gốc. Cần nhập học liệu V5 trước; không tự tạo khóa trống.')
    created = 0
    for row in read_source():
        if row['kind'] != 'new_lesson':
            continue
        course = courses[row['course_code']]
        if (course.id, row['lesson_number']) in existing:
            continue  # idempotent, never edit existing lesson
        lesson = Lesson(course_id=course.id, lesson_number=row['lesson_number'],
                        title=row['title'], objective=row['objective'] + ' — Bản nháp Teacher kiểm duyệt.',
                        estimated_minutes=row['estimated_minutes'], is_published=False)
        db.add(lesson)
        db.flush()
        for i, w in enumerate(row['vocabulary'], 1):
            db.add(Vocabulary(lesson_id=lesson.id, order_index=i, hanzi=w['hanzi'],
                              pinyin=w['pinyin'], meaning_vi=w['meaning_vi'], word_type='topic_v15_draft'))
        section = LessonSection(lesson_id=lesson.id,
                                section_key=f'topic_v15_{row["lesson_number"]}_dialogue',
                                section_type='dialogue', title='Bài khóa (Hội thoại) — Teacher duyệt',
                                order_index=1, source_type='editorial')
        db.add(section)
        db.flush()
        for i, line in enumerate(row['dialogue'], 1):
            db.add(LessonSectionLine(section_id=section.id, order_index=i,
                     speaker=line['speaker'], hanzi=line['hanzi'],
                     pinyin=line['pinyin'], meaning_vi=line['meaning_vi']))
        for i, q in enumerate(row['quiz_seed'], 1):
            db.add(Exercise(lesson_id=lesson.id, order_index=i, exercise_type='multiple_choice',
                     question=q['question'], options=q['options'],
                     correct_answer=q['correct_answer'], explanation_vi=q['explanation_vi']))
        created += 1
    for course in courses.values():
        # Course capacity metadata only; do not change activation.
        if course.total_lessons < 10:
            course.total_lessons = 10
    db.flush()
    return {'lessons_created': created, 'words_created': created*9,
            'quizzes_created': created*5, 'published_automatically': 0,
            'message': 'Đã tạo bài 6–10 ở trạng thái nháp. Bài 1–5 không bị thay đổi.'}


def add_supplement(db: Session, lesson_id: int, *, confirmation: str):
    lesson = db.get(Lesson, lesson_id)
    course = db.get(Course, lesson.course_id) if lesson else None
    if not lesson or not course or course.code not in CODES or lesson.lesson_number > 5:
        raise ValueError('Bài không thuộc phạm vi bổ sung V15.1.')
    row = next((r for r in read_source() if r['course_code']==course.code
                and r['lesson_number']==lesson.lesson_number and r['kind']=='supplement'),None)
    if not row or lesson.title != row['source_title']:
        raise ValueError('Tiêu đề bài đã đổi; cần Teacher rà soát thủ công, không tự ghép từ.')
    if confirmation != f'BO SUNG BAI {lesson.id}':
        raise ValueError(f'Xác nhận chưa đúng. Hãy nhập BO SUNG BAI {lesson.id}.')
    if any(student_history(db, lesson.id).values()):
        raise ValueError('Bài có lịch sử học viên. Không bổ sung qua V15.1; hãy dùng quy trình biên tập/phiên bản học liệu an toàn.')
    # Lock lesson for concurrent Teacher requests; re-read words after the lock.
    db.execute(select(Lesson.id).where(Lesson.id==lesson.id).with_for_update()).one()
    vocab = db.scalars(select(Vocabulary).where(Vocabulary.lesson_id==lesson.id).order_by(Vocabulary.order_index)).all()
    known = {v.hanzi.strip() for v in vocab}
    additions = [w for w in row['vocabulary'] if w['hanzi'] not in known]
    if len(vocab)+len(additions)>10:
        raise ValueError('Bài đã có quá nhiều từ; không tự vượt giới hạn 10 từ.')
    if len(vocab)>=9 or not additions:
        return {'lesson_id':lesson.id,'words_added':0,'already_sufficient':True}
    if lesson.is_published:
        # Publishing state must be changed only through an explicit separate workflow;
        # even confirmation here is not consent to remove a published lesson.
        raise ValueError('Bài đang xuất bản. Vui lòng đưa bài về nháp bằng quy trình Teacher trước khi bổ sung.')
    offset = max((v.order_index for v in vocab), default=0)
    for i,w in enumerate(additions,1):
        db.add(Vocabulary(lesson_id=lesson.id, order_index=offset+i,
                          hanzi=w['hanzi'], pinyin=w['pinyin'], meaning_vi=w['meaning_vi'],
                          word_type='topic_v15_draft'))
    db.flush()
    return {'lesson_id':lesson.id, 'words_added':len(additions),
            'vocabulary_count':len(vocab)+len(additions), 'published_automatically':False}
