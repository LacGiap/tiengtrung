# Stage 1: Build React + Vite frontend bundle
FROM node:22-alpine AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Production FastAPI + Built Web Frontend + Cloud DB Auto-Bootstrap
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    SERVE_FRONTEND=true \
    FRONTEND_DIST_DIR=/app/backend/frontend_dist

WORKDIR /app/backend

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements-cloud.txt ./requirements-cloud.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements-cloud.txt

COPY backend/app ./app
COPY backend/apk ./apk
COPY backend/data ./data
COPY backend/migrations ./migrations
COPY backend/alembic.ini ./alembic.ini
COPY backend/scripts/cloud_bootstrap.py ./scripts/cloud_bootstrap.py
COPY --from=frontend-builder /build/frontend/dist ./frontend_dist

RUN mkdir -p /app/backend/storage/videos /app/backend/storage/tts_cache /app/backend/storage/uploads

EXPOSE 8000

CMD ["sh", "-c", "python scripts/cloud_bootstrap.py && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
