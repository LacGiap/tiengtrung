"""Teacher-only preview and explicitly confirmed topic curriculum extension."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.permissions import require_teacher
from app.db.database import get_db
from app.models.user import User
from app.services.topic_v15_service import preview, import_new_drafts, add_supplement

router = APIRouter(prefix='/teacher/topic-v15', tags=['Teacher – Mở rộng chủ đề V15'])

class ConfirmSupplement(BaseModel):
    confirmation: str

@router.get('/preview')
def get_preview(user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    return preview(db)

@router.post('/import-new')
def import_topic_drafts(user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    try:
        result=import_new_drafts(db)
        db.commit()
        return result
    except (ValueError, IntegrityError) as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f'Nhập học liệu dừng để bảo vệ database: {exc}') from exc
    except Exception:
        db.rollback()
        raise

@router.post('/supplements/{lesson_id}')
def add_words(lesson_id: int, data: ConfirmSupplement,
              user: User = Depends(require_teacher), db: Session = Depends(get_db)):
    try:
        result = add_supplement(db, lesson_id, confirmation=data.confirmation)
        db.commit()
        return result
    except (ValueError, IntegrityError) as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception:
        db.rollback()
        raise
