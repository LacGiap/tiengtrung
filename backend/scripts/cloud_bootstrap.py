"""Idempotent Cloud DB bootstrapper: ensures all tables exist and seeds curriculum on first boot.

Safe to run on every container start:
- Never drops existing data or overwrites existing user accounts/progress.
- Creates all SQLAlchemy tables + personal vocabulary deck tables if missing.
- Populates HSK 1, HSK 2, and topic courses from cloud_curriculum_seed.json.gz only when `courses` is empty.
- Creates default demo teacher & student accounts only when `users` is empty.
"""
from __future__ import annotations

import gzip
import json
import os
import sys
import time
from pathlib import Path

from sqlalchemy import inspect, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import hash_password  # noqa: E402
from app.db.database import Base, engine  # noqa: E402
import app.models  # noqa: E402, F401
import app.models.gamification  # noqa: E402, F401

SEED_PATH = BACKEND_DIR / "data" / "cloud_curriculum_seed.json.gz"

CURRICULUM_TABLES = [
    "courses",
    "lessons",
    "vocabularies",
    "lesson_sections",
    "lesson_section_lines",
    "exercises",
    "grammar_points",
    "lesson_proper_nouns",
    "hsk1_book_versions",
]


def _wait_for_db(max_attempts: int = 12, delay_sec: float = 2.0) -> None:
    last_err: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except Exception as exc:
            last_err = exc
            print(f"[bootstrap] Waiting for database ({attempt}/{max_attempts}): {exc}")
            time.sleep(delay_sec)
    raise RuntimeError(f"Database unreachable after {max_attempts} attempts: {last_err}")


def _ensure_schema() -> None:
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS vocabulary_decks (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    name VARCHAR(100) NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS personal_cards (
                    id SERIAL PRIMARY KEY,
                    deck_id INTEGER NOT NULL REFERENCES vocabulary_decks(id) ON DELETE CASCADE,
                    hanzi TEXT NOT NULL,
                    pinyin TEXT NOT NULL DEFAULT '',
                    meaning_vi TEXT NOT NULL,
                    group_name TEXT NOT NULL DEFAULT '',
                    example TEXT NOT NULL DEFAULT '',
                    word_type VARCHAR(100) NOT NULL DEFAULT ''
                )
                """
            )
        )
        conn.execute(text("ALTER TABLE lesson_sections ADD COLUMN IF NOT EXISTS image_url TEXT"))
        conn.execute(text("ALTER TABLE exercises ALTER COLUMN correct_answer TYPE TEXT"))
    print("[bootstrap] Schema verified.")


def _seed_curriculum_if_empty() -> None:
    if not SEED_PATH.is_file():
        print(f"[bootstrap] Seed file not found at {SEED_PATH}, skipping curriculum seed.")
        return

    with engine.connect() as conn:
        course_count = conn.execute(text("SELECT COUNT(*) FROM courses")).scalar() or 0
    if course_count > 0:
        print(f"[bootstrap] Curriculum already present ({course_count} courses). Skipping seed.")
        return

    with gzip.open(SEED_PATH, "rb") as fh:
        payload = json.loads(fh.read().decode("utf-8"))

    insp = inspect(engine)
    with engine.begin() as conn:
        for table in CURRICULUM_TABLES:
            rows = payload.get(table) or []
            if not rows:
                continue
            table_cols = {c["name"]: c for c in insp.get_columns(table)}
            json_cols = {
                name
                for name, meta in table_cols.items()
                if "JSON" in str(meta["type"]).upper()
            }
            valid_cols = [c for c in rows[0].keys() if c in table_cols]
            col_list = ", ".join(f'"{c}"' for c in valid_cols)
            param_list = ", ".join(
                f"CAST(:{c} AS JSON)" if c in json_cols else f":{c}"
                for c in valid_cols
            )
            stmt = text(f'INSERT INTO "{table}" ({col_list}) VALUES ({param_list}) ON CONFLICT DO NOTHING')

            batch: list[dict] = []
            for row in rows:
                item = {}
                for c in valid_cols:
                    val = row.get(c)
                    if c in json_cols and val is not None and not isinstance(val, str):
                        item[c] = json.dumps(val, ensure_ascii=False)
                    else:
                        item[c] = val
                batch.append(item)
            conn.execute(stmt, batch)

            # Reset PostgreSQL sequence so future INSERTs get safe next IDs
            conn.execute(
                text(
                    f"""
                    SELECT setval(
                        pg_get_serial_sequence('"{table}"', 'id'),
                        COALESCE((SELECT MAX(id) FROM "{table}"), 1),
                        true
                    )
                    """
                )
            )
            print(f"[bootstrap] Seeded {table}: {len(batch)} rows")


def _seed_demo_users_if_empty() -> None:
    with engine.connect() as conn:
        user_count = conn.execute(text("SELECT COUNT(*) FROM users")).scalar() or 0
    if user_count > 0:
        return

    teacher_email = os.getenv("DEFAULT_TEACHER_EMAIL", "teacher@chineseai.vn").strip()
    teacher_pass = os.getenv("DEFAULT_TEACHER_PASSWORD", "Teacher123!").strip()
    student_email = os.getenv("DEFAULT_STUDENT_EMAIL", "hocvien@chineseai.vn").strip()
    student_pass = os.getenv("DEFAULT_STUDENT_PASSWORD", "Student123!").strip()

    with engine.begin() as conn:
        for email, full_name, role, raw_pass in [
            (teacher_email, "Giáo viên Chinese AI", "teacher", teacher_pass),
            (student_email, "Học viên Demo", "student", student_pass),
        ]:
            uid = conn.execute(
                text(
                    """
                    INSERT INTO users (email, password_hash, full_name, role, is_active, created_at, updated_at)
                    VALUES (:email, :pw, :name, :role, TRUE, NOW(), NOW())
                    ON CONFLICT (email) DO NOTHING
                    RETURNING id
                    """
                ),
                {"email": email, "pw": hash_password(raw_pass), "name": full_name, "role": role},
            ).scalar()
            if uid:
                conn.execute(
                    text(
                        """
                        INSERT INTO user_profiles (user_id, current_level, target_level, daily_minutes, learning_goal, main_focus, created_at, updated_at)
                        VALUES (:uid, 'HSK1', 'HSK2', 20, 'Giao tiếp & Thi HSK', 'speaking', NOW(), NOW())
                        ON CONFLICT DO NOTHING
                        """
                    ),
                    {"uid": uid},
                )
    print(f"[bootstrap] Seeded initial demo accounts: {teacher_email} & {student_email}")


def main() -> None:
    _wait_for_db()
    _ensure_schema()
    _seed_curriculum_if_empty()
    _seed_demo_users_if_empty()
    print("[bootstrap] Cloud database bootstrap complete!")


if __name__ == "__main__":
    main()
