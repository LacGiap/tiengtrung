from fastapi import FastAPI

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