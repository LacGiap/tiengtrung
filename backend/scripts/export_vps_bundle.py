"""Export local PostgreSQL dump + uploaded videos into deploy_bundle/ for VPS migration.

Does NOT print passwords. Output folder `deploy_bundle/` is gitignored.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_DIR = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings  # noqa: E402


def _find_pg_dump() -> str:
    found = shutil.which("pg_dump")
    if found:
        return found
    for ver in ("18", "17", "16", "15", "14"):
        candidate = Path(rf"C:\Program Files\PostgreSQL\{ver}\bin\pg_dump.exe")
        if candidate.is_file():
            return str(candidate)
    raise FileNotFoundError("Khong tim thay pg_dump.exe. Hay kiem tra cai dat PostgreSQL.")


def main() -> None:
    bundle_dir = PROJECT_DIR / "deploy_bundle"
    bundle_dir.mkdir(parents=True, exist_ok=True)
    sql_path = bundle_dir / "db_full.sql"

    pg_dump = _find_pg_dump()
    env = os.environ.copy()
    env["PGPASSWORD"] = settings.DB_PASSWORD

    cmd = [
        pg_dump,
        "-h",
        settings.DB_HOST,
        "-p",
        str(settings.DB_PORT),
        "-U",
        settings.DB_USER,
        "-d",
        settings.DB_NAME,
        "--no-owner",
        "--no-privileges",
        "--clean",
        "--if-exists",
        "-f",
        str(sql_path),
    ]
    print(f"[export] Running pg_dump on database '{settings.DB_NAME}'...")
    subprocess.run(cmd, env=env, check=True)
    print(f"[export] Wrote {sql_path} ({sql_path.stat().st_size:,} bytes)")

    src_videos = BACKEND_DIR / "storage" / "videos"
    dst_videos = bundle_dir / "videos"
    if src_videos.is_dir():
        if dst_videos.exists():
            shutil.rmtree(dst_videos)
        shutil.copytree(src_videos, dst_videos)
        count = sum(1 for _ in dst_videos.rglob("*") if _.is_file())
        print(f"[export] Copied {count} video/index files to {dst_videos}")
    else:
        print("[export] No local uploaded videos folder found, skipping.")

    print("[export] Done! Upload deploy_bundle/ to your VPS using scp.")


if __name__ == "__main__":
    main()
