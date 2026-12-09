"""Export clean, secret-free curriculum data from PostgreSQL to backend/data/cloud_curriculum_seed.json.gz.

Run locally whenever you update lessons/courses and want the Cloud DB bootstrapper
to seed the latest curriculum automatically on a fresh deployment.
"""
from __future__ import annotations

import gzip
import json
import sys
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from sqlalchemy import inspect, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.database import engine  # noqa: E402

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

OUTPUT_PATH = BACKEND_DIR / "data" / "cloud_curriculum_seed.json.gz"


def _serialize_val(val):
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, Decimal):
        return float(val)
    return val


def main() -> None:
    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())
    payload: dict[str, list[dict]] = {}

    with engine.connect() as conn:
        for table in CURRICULUM_TABLES:
            if table not in existing_tables:
                continue
            # Nullify any FK referencing tables outside CURRICULUM_TABLES (e.g., users, textbook_materials)
            external_fk_cols: set[str] = set()
            for fk in insp.get_foreign_keys(table):
                if fk.get("referred_table") not in CURRICULUM_TABLES:
                    for col in fk.get("constrained_columns", []):
                        external_fk_cols.add(col)

            rows = conn.execute(text(f'SELECT * FROM "{table}" ORDER BY id ASC')).mappings().all()
            cleaned_rows: list[dict] = []
            for row in rows:
                item = {}
                for k, v in dict(row).items():
                    if k in external_fk_cols:
                        item[k] = None
                    else:
                        item[k] = _serialize_val(v)
                cleaned_rows.append(item)
            payload[table] = cleaned_rows
            print(f"Exported {table}: {len(cleaned_rows)} rows (cleared FKs: {sorted(external_fk_cols)})")

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with gzip.open(OUTPUT_PATH, "wb", compresslevel=9) as fh:
        fh.write(raw_bytes)
    print(f"Wrote {OUTPUT_PATH} ({OUTPUT_PATH.stat().st_size:,} bytes gzipped from {len(raw_bytes):,} bytes JSON)")


if __name__ == "__main__":
    main()
