from app.routers.teacher_smart_pdf import router as smart_pdf_router
from app.routers.teacher_smart_pdf_apply import router as smart_pdf_apply_router
from app.routers.teacher_smart_pdf_editor import router as smart_pdf_editor_router
from fastapi import Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.routers.profile import router as profile_router
from app.routers.learning_path_v160 import router as learning_path_v160_router
from app.db.database import get_db
from app.core.config import settings
from app.routers.auth import router as auth_router
from fastapi.middleware.cors import CORSMiddleware
from app.routers.learning import router as learning_router
from app.routers import review
from app.routers import ai_tutor
from app.routers import teacher, admin
from app.routers.ai_context import router as ai_context_router
from app.routers.personalization import (
    router as personalization_router,
)
from app.routers.ai_tutor_context import router as ai_tutor_context_router
from app.routers.teacher_materials import router as teacher_materials_router
from app.routers.teacher_extraction import router as teacher_extraction_router
from app.routers.teacher_draft_import import router as teacher_draft_import_router
from app.routers.teacher_publication import router as teacher_publication_router
from app.routers.teacher_hsk1_book import router as teacher_hsk1_book_router
from app.routers.teacher_library_import import router as teacher_library_import_router

from app.routers.teacher_lesson_deletion import router as teacher_lesson_deletion_router
from app.routers.teacher_topic_v15 import router as teacher_topic_v15_router
from app.routers.course_catalog_v15 import router as course_catalog_v15_router
from app.routers.teacher_topic_batch import router as teacher_topic_batch_router
from app.routers.teacher_hsk1_versions import router as hsk1_versions_router
from app.routers.teacher_hsk1_releases import router as hsk1_releases_router
from app.routers.student_hsk1_versions import router as student_hsk1_versions_router
from app.routers.video_learning import router as video_learning_router
from app.routers.vocabulary_decks import router as vocabulary_decks_router

app = FastAPI(
    title="Chinese Learning AI API",
    description="Backend API for AI-powered Chinese learning platform",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(learning_path_v160_router)
app.include_router(learning_router)
app.include_router(review.router)
app.include_router(ai_tutor.router)
app.include_router(teacher.router)
app.include_router(teacher_lesson_deletion_router)
app.include_router(admin.router)
app.include_router(ai_context_router)
app.include_router(
    personalization_router
)
app.include_router(ai_tutor_context_router)
app.include_router(teacher_materials_router)
app.include_router(smart_pdf_router)
app.include_router(smart_pdf_apply_router)
app.include_router(smart_pdf_editor_router)
app.include_router(teacher_extraction_router)
app.include_router(teacher_draft_import_router)
app.include_router(teacher_publication_router)
app.include_router(teacher_hsk1_book_router)
app.include_router(teacher_library_import_router)
app.include_router(teacher_topic_v15_router)
app.include_router(course_catalog_v15_router)
app.include_router(teacher_topic_batch_router)
app.include_router(hsk1_versions_router)
app.include_router(hsk1_releases_router)
app.include_router(student_hsk1_versions_router)
app.include_router(video_learning_router)
app.include_router(vocabulary_decks_router)
@app.get("/")
def home():
    return {
        "message": "Chinese Learning AI Backend is running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "ok"
    }


@app.get("/db-test")
def database_test(db: Session = Depends(get_db)):
    result = db.execute(text("SELECT 1")).scalar()

    return {
        "database": "connected",
        "result": result,
    }
