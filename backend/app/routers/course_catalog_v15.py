"""Public catalog: safe metadata, never expose unpublished lesson contents or IDs."""
from fastapi import APIRouter, Depends
from sqlalchemy import select, or_
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.models.course import Course
from app.models.lesson import Lesson
from app.services.hsk1_title_display_v1581 import public_lesson_title

router=APIRouter(prefix='/catalog',tags=['Thư viện khóa học'])
TOPIC_META={
 'CD_VANPHONG_26': ('Văn phòng','💻','office'),
 'CD_NHAMAY_26': ('Nhà máy & sản xuất','🏭','factory'),
 'CD_KHOVAN_26': ('Kho vận & Logistics','📦','logistics'),
 'CD_KINHDOANH_26': ('Kinh doanh','🤝','business'),
 'CD_NHAHANG_26': ('Nhà hàng & dịch vụ','🍽️','restaurant'),
 'CD_DULICH_26': ('Du lịch','✈️','travel'),
}

@router.get('/courses')
def catalog(db: Session=Depends(get_db)):
    codes=['HSK1_ED_2026', *TOPIC_META]
    rows=db.scalars(select(Course).where(or_(Course.code.in_(codes),Course.code.like('HSK2%'))).order_by(Course.id)).all()
    out=[]
    for course in rows:
        lessons=db.scalars(select(Lesson).where(Lesson.course_id==course.id).order_by(Lesson.lesson_number)).all()
        active=bool(course.is_active)
        is_topic=course.code in TOPIC_META
        planned=max(10 if is_topic else (15 if course.code=='HSK1_ED_2026' else 0), course.total_lessons or 0, len(lessons))
        total_ready=sum(1 for l in lessons if l.is_published and active)
        lesson_map={l.lesson_number:l for l in lessons}
        icon=TOPIC_META[course.code][1] if is_topic else '📚'
        category='topic' if is_topic else 'hsk'
        out.append({
            'id':course.id,'code':course.code,'title':course.title,
            'description':course.description or '', 'category':category, 'icon':icon,
            'planned_lessons':planned,'published_lessons':total_ready,
            'total_created':len(lessons), 'is_active':active,
            'status':'available' if total_ready else 'preparing',
            'lessons':[
                {'lesson_number':n,
                 # Only return content title/ID for published AND active lessons.
                 'id':lesson_map[n].id if n in lesson_map and active and lesson_map[n].is_published else None,
                 'title':public_lesson_title(db, lesson_map[n]) if n in lesson_map and active and lesson_map[n].is_published else f'Bài {n} · Chờ Teacher duyệt',
                 'estimated_minutes':lesson_map[n].estimated_minutes if n in lesson_map and active and lesson_map[n].is_published else None,
                 'available': bool(n in lesson_map and active and lesson_map[n].is_published)}
                for n in range(1,planned+1)
            ],
        })
    out.sort(key=lambda x:(0 if x['category']=='hsk' else 1, list(TOPIC_META).index(x['code']) if x['category']=='topic' else 0))
    # HSK2 placeholder conveys status, never fabricates lessons or course DB IDs.
    if not any(c['code'].startswith('HSK2') for c in out):
        out.append({'id':None,'code':'HSK2_PLANNED','title':'HSK 2 — Đang chuẩn bị',
                'description':'Học liệu HSK 2 được Teacher bổ sung và duyệt sau.',
                'category':'hsk','icon':'📘','planned_lessons':0,
                'published_lessons':0,'total_created':0,'is_active':False,
                'status':'preparing','lessons':[]})
    return {'courses':out,'total_courses':len(out),
            'note':'Chỉ bài được xuất bản thuộc khóa đang kích hoạt mới mở được. Không trả học liệu bản nháp.'}
