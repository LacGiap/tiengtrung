from fastapi import Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.database import get_db


app = FastAPI(
    title="Chinese Learning AI API",
    description="Backend API for AI-powered Chinese learning platform",
    version="0.1.0",
)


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