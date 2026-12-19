from app.routers.teacher_smart_pdf import router as smart_pdf_router
from app.routers.teacher_smart_pdf_apply import router as smart_pdf_apply_router
from app.routers.teacher_smart_pdf_editor import router as smart_pdf_editor_router
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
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
from app.routers.gamification import router as gamification_router
from app.routers.ai_speaking import router as ai_speaking_router
from app.routers.teacher_quest_extractor import router as teacher_quest_extractor_router
from app.routers.mobile_app import router as mobile_app_router
from app.routers.notifications import router as notifications_router
from app.routers.hsk_exams import student_router as hsk_exams_router, teacher_router as teacher_hsk_exams_router
from app.routers.lesson_skill_test import router as lesson_skill_test_router
from app.routers.lesson_ai_dialogue import router as lesson_ai_dialogue_router

app = FastAPI(
    title="Koala Chinese AI API",
    description="Backend API for AI-powered Chinese learning platform",
    version="0.1.0",
)

_cors_origins = list(
    dict.fromkeys(
        [
            *settings.CORS_ORIGINS,
            "https://koala.chat4all.vn",
            "http://localhost",
            "https://localhost",
            "capacitor://localhost",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )
)
if settings.PUBLIC_BASE_URL:
    _cors_origins.append(settings.PUBLIC_BASE_URL.rstrip("/"))


class StripApiPrefixMiddleware:
    """Allow unified single-domain cloud hosting where frontend calls /api/* on the same origin."""

    def __init__(self, asgi_app):
        self.asgi_app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            path = scope.get("path", "")
            if path == "/api":
                scope = {**scope, "path": "/"}
            elif path.startswith("/api/"):
                scope = {**scope, "path": path[4:]}
        await self.asgi_app(scope, receive, send)


app.add_middleware(StripApiPrefixMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|.+\.onrender\.com|.+\.up\.railway\.app|.+\.vercel\.app|.+\.netlify\.app)(:\d+)?$",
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
app.include_router(gamification_router)
app.include_router(ai_speaking_router)
app.include_router(teacher_quest_extractor_router)
app.include_router(mobile_app_router)
app.include_router(notifications_router)
app.include_router(hsk_exams_router)
app.include_router(teacher_hsk_exams_router)
app.include_router(lesson_skill_test_router)
app.include_router(lesson_ai_dialogue_router)
def _resolve_frontend_dist() -> Path | None:
    if not settings.SERVE_FRONTEND:
        return None
    candidates: list[Path] = []
    if settings.FRONTEND_DIST_DIR:
        candidates.append(Path(settings.FRONTEND_DIST_DIR))
    candidates.append(Path(__file__).resolve().parents[1] / "frontend_dist")
    candidates.append(Path(__file__).resolve().parents[2] / "frontend" / "dist")
    for p in candidates:
        if (p / "index.html").is_file():
            return p.resolve()
    return None


FRONTEND_DIST = _resolve_frontend_dist()


@app.get("/")
def home():
    if FRONTEND_DIST is not None:
        return FileResponse(FRONTEND_DIST / "index.html")
    return {
        "message": "Koala Chinese AI Backend is running"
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


if FRONTEND_DIST is not None:
    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_frontend(full_path: str):
        candidate = (FRONTEND_DIST / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail="Not found") from exc
        if candidate.is_file():
            return FileResponse(candidate)
        # Never swallow unknown API-like requests with index.html
        if full_path.startswith(("auth/", "learning/", "teacher/", "admin/", "videos/", "ai-speaking/", "ai-tutor/", "vocabulary-decks/", "gamification/", "mobile-app/", "notifications/", "review/", "profile/", "exams/media/")):
            raise HTTPException(status_code=404, detail="Not found")
        return FileResponse(FRONTEND_DIST / "index.html")
