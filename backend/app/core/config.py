from pathlib import Path

from pydantic_settings import (
    BaseSettings,
    SettingsConfigDict,
)
from sqlalchemy import URL


# backend/app/core/config.py
# parents[0] = core
# parents[1] = app
# parents[2] = backend
BASE_DIR = Path(
    __file__
).resolve().parents[2]

ENV_FILE = (
    BASE_DIR
    / ".env"
)


class Settings(BaseSettings):
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:5174"]
    DATABASE_URL: str = ""
    DB_HOST: str = "localhost"
    DB_PORT: int = 5432
    DB_NAME: str = "chinese_learning_ai"
    DB_USER: str = "postgres"
    DB_PASSWORD: str = ""

    JWT_SECRET_KEY: str = "dev-only-change-jwt-secret-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 43200  # 30 days
    REMEMBER_ME_EXPIRE_MINUTES: int = 43200   # 30 days when remember_me=True
    SHORT_SESSION_EXPIRE_MINUTES: int = 1440  # 24 hours when remember_me=False

    PUBLIC_BASE_URL: str = ""
    ANDROID_APK_URL: str = ""
    SERVE_FRONTEND: bool = False
    FRONTEND_DIST_DIR: str = ""

    gemini_api_key: str = ""
    gemini_api_keypdf: str = ""
    gemini_api_keydoc: str = ""
    gemini_api_keyviet: str = ""
    gemini_api_keynghe: str = ""
    gemini_api_keynoi: str = ""
    gemini_extraction_modeldoc: str = ""
    gemini_extraction_modelviet: str = ""
    gemini_extraction_modelnghe: str = ""
    gemini_extraction_modelnoi: str = ""
    gemini_model: str = "gemini-3.5-flash"

    model_config = SettingsConfigDict(
        env_file=str(
            ENV_FILE
        ),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    def resolved_database_url(self) -> str | URL:
        raw = (self.DATABASE_URL or "").strip()
        if raw:
            if raw.startswith("postgres://"):
                return "postgresql+psycopg://" + raw[len("postgres://"):]
            if raw.startswith("postgresql://") and "+psycopg" not in raw.split("://", 1)[0]:
                return "postgresql+psycopg://" + raw[len("postgresql://"):]
            return raw
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.DB_USER,
            password=self.DB_PASSWORD,
            host=self.DB_HOST,
            port=self.DB_PORT,
            database=self.DB_NAME,
        )


settings = Settings()
