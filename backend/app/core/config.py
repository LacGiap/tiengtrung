from pathlib import Path

from pydantic_settings import (
    BaseSettings,
    SettingsConfigDict,
)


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
    DB_HOST: str
    DB_PORT: int = 5432
    DB_NAME: str
    DB_USER: str
    DB_PASSWORD: str

    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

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


settings = Settings()
