"""Automated verification tests for security, concurrency, SM-2 SRS, and atomic I/O fixes."""
from __future__ import annotations

import threading
import time
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.auth import get_current_user
from app.core.permissions import require_admin
from app.db.database import SessionLocal
from app.main import app
from app.models.gamification import GamificationRewardLog, UserGamification
from app.models.smart_pdf_draft import SmartPdfDraft
from app.models.textbook_material import TextbookMaterial
from app.models.user import User
from app.routers import review as review_router
from app.routers import teacher_smart_pdf as smart_pdf_router
from app.routers import video_learning


def _pick_users():
    with SessionLocal() as db:
        student = db.scalar(select(User).where(User.role == "student").limit(1))
        admin = db.scalar(select(User).where(User.role == "admin").limit(1))
        teacher = db.scalar(select(User).where(User.role.in_(["teacher", "admin"])).limit(1))
    assert student is not None, "Need at least 1 student user in DB"
    assert admin is not None, "Need at least 1 admin user in DB"
    assert teacher is not None, "Need at least 1 teacher/admin user in DB"
    return student, teacher, admin


def test_admin_update_user_guards():
    _, _, admin = _pick_users()
    client = TestClient(app)
    app.dependency_overrides[require_admin] = lambda: admin
    try:
        # 1. Missing user -> 404 (not 500)
        r404 = client.patch("/admin/users/9999999", json={"role": "student"})
        assert r404.status_code == 404, r404.text

        # 2. Invalid role -> 400 (strict whitelist)
        r_bad = client.patch(f"/admin/users/{admin.id}", json={"role": "superadmin"})
        assert r_bad.status_code == 400, r_bad.text

        # 3. Admin self-demotion -> 400
        r_demote = client.patch(f"/admin/users/{admin.id}", json={"role": "student"})
        assert r_demote.status_code == 400, r_demote.text

        # 4. Admin self-deactivation -> 400
        r_lock = client.patch(f"/admin/users/{admin.id}", json={"is_active": False})
        assert r_lock.status_code == 400, r_lock.text
    finally:
        app.dependency_overrides.clear()


def test_gamification_anti_farming_and_double_spend():
    student, _, _ = _pick_users()
    client = TestClient(app)
    app.dependency_overrides[get_current_user] = lambda: student

    # Snapshot original gamification state so DB stays clean after test
    with SessionLocal() as db:
        orig_row = db.scalar(select(UserGamification).where(UserGamification.user_id == student.id))
        orig_snapshot = (
            {
                "coins": orig_row.coins,
                "weekly_coins": orig_row.weekly_coins,
                "equipped_skin": orig_row.equipped_skin,
                "unlocked_skins_json": orig_row.unlocked_skins_json,
            }
            if orig_row
            else None
        )
        # Clear any existing test logs for today
        for log in db.scalars(select(GamificationRewardLog).where(GamificationRewardLog.user_id == student.id)).all():
            db.delete(log)
        db.commit()

    try:
        # 1. Client asks for 300 coins for source="game" -> server clamps to 40
        r1 = client.post("/gamification/reward", json={"source": "game", "amount": 300})
        assert r1.status_code == 200, r1.text
        assert r1.json()["awarded"] == 40, f"Expected clamped 40, got {r1.json()['awarded']}"

        # 2. Immediate spam retry for same source -> 429 cooldown
        r2 = client.post("/gamification/reward", json={"source": "game", "amount": 40})
        assert r2.status_code == 429, f"Expected 429 cooldown, got {r2.status_code}"

        # 3. Concurrent double-spend test: give exact balance for 1 common skin (300 coins)
        # and fire 2 simultaneous buy requests for 2 different 300-coin skins.
        with SessionLocal() as db:
            row = db.scalar(select(UserGamification).where(UserGamification.user_id == student.id))
            row.coins = 300
            row.unlocked_skins_json = '["default", "student"]'
            db.commit()

        results: list[int] = []
        barrier = threading.Barrier(2)

        def buy_worker(skin_id: str):
            local_client = TestClient(app)
            barrier.wait()
            resp = local_client.post("/gamification/skins/buy", json={"skin_id": skin_id})
            results.append(resp.status_code)

        t1 = threading.Thread(target=buy_worker, args=("graduate",))
        t2 = threading.Thread(target=buy_worker, args=("hoodie",))
        t1.start()
        t2.start()
        t1.join()
        t2.join()

        assert sorted(results) == [200, 400], f"Double-spend occurred! statuses={results}"
        with SessionLocal() as db:
            final_row = db.scalar(select(UserGamification).where(UserGamification.user_id == student.id))
            assert final_row.coins == 0, f"Expected 0 coins left, got {final_row.coins}"
    finally:
        app.dependency_overrides.clear()
        with SessionLocal() as db:
            for log in db.scalars(select(GamificationRewardLog).where(GamificationRewardLog.user_id == student.id)).all():
                db.delete(log)
            if orig_snapshot:
                row = db.scalar(select(UserGamification).where(UserGamification.user_id == student.id))
                if row:
                    for k, v in orig_snapshot.items():
                        setattr(row, k, v)
            db.commit()


def test_smart_pdf_in_flight_prevents_duplicate_gemini_calls():
    _, teacher, _ = _pick_users()
    with SessionLocal() as db:
        mat = db.scalar(select(TextbookMaterial).limit(1))
        if mat is None:
            return  # Skip if no textbook material seeded in DB
        job = SmartPdfDraft(
            material_id=mat.id,
            created_by_id=teacher.id,
            page_spec="1-2",
            selected_pages=[1, 2],
            page_results={},
            group_links={},
            status="draft",
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        mat_id, job_id = mat.id, job.id

    called_pages: list[int] = []
    call_lock = threading.Lock()
    entered_first = threading.Event()

    def fake_extract(_path, page: int):
        with call_lock:
            called_pages.append(page)
        entered_first.set()
        time.sleep(0.25)
        return "mock-gemini", {"pdf_page": page, "page_kind": "other", "warnings": []}

    app.dependency_overrides[smart_pdf_router.require_textbook_teacher] = lambda: teacher
    try:
        with patch.object(smart_pdf_router, "extract_smart_page", side_effect=fake_extract), patch.object(
            smart_pdf_router, "_material_file", return_value="dummy.pdf"
        ):
            statuses: list[int] = []

            def hit_next():
                c = TestClient(app)
                r = c.post(f"/teacher/materials/{mat_id}/smart-jobs/{job_id}/extract-next")
                statuses.append(r.status_code)

            t1 = threading.Thread(target=hit_next)
            t2 = threading.Thread(target=hit_next)
            t1.start()
            entered_first.wait(timeout=2.0)
            t2.start()
            t1.join()
            t2.join()

            assert statuses == [200, 200], f"Expected both extract-next to succeed on distinct pages, got {statuses}"
            assert sorted(called_pages) == [1, 2], f"Duplicate Gemini call detected! called_pages={called_pages}"

            # Also verify duplicate specific-page request returns 409 while in-flight
            with SessionLocal() as db:
                j = db.get(SmartPdfDraft, job_id)
                j.page_results = {}
                db.commit()

            called_pages.clear()
            entered_first.clear()
            spec_statuses: list[int] = []

            def hit_specific():
                c = TestClient(app)
                r = c.post(f"/teacher/materials/{mat_id}/smart-jobs/{job_id}/pages/1/extract")
                spec_statuses.append(r.status_code)

            s1 = threading.Thread(target=hit_specific)
            s2 = threading.Thread(target=hit_specific)
            s1.start()
            entered_first.wait(timeout=2.0)
            s2.start()
            s1.join()
            s2.join()

            assert sorted(spec_statuses) == [200, 409], f"Expected [200, 409], got {spec_statuses}"
            assert called_pages == [1], f"Specific page called Gemini twice! {called_pages}"
    finally:
        app.dependency_overrides.clear()
        with SessionLocal() as db:
            j = db.get(SmartPdfDraft, job_id)
            if j:
                db.delete(j)
                db.commit()


def test_srs_sm2_separates_again_and_hard_with_ease_factor():
    rev = SimpleNamespace(review_count=3, correct_streak=3, interval_days=6, ease_factor=2.5)
    again_streak, again_int, again_status, again_ef = review_router.calculate_next_review(rev, 0)
    hard_streak, hard_int, hard_status, hard_ef = review_router.calculate_next_review(rev, 1)
    good_streak, good_int, good_status, good_ef = review_router.calculate_next_review(rev, 2)
    easy_streak, easy_int, easy_status, easy_ef = review_router.calculate_next_review(rev, 3)

    assert (again_streak, again_int, again_status) == (0, 1, "learning")
    assert again_ef < hard_ef < good_ef < easy_ef
    assert hard_int > again_int and hard_streak >= 1 and hard_status == "reviewing"
    assert good_int == round(6 * 2.5)
    assert easy_int > good_int


def test_video_index_atomic_concurrent_access():
    original = video_learning._load_index()
    errors: list[Exception] = []

    def worker():
        try:
            for _ in range(5):
                items = video_learning._load_index()
                video_learning._save_index(items)
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=worker) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert not errors, f"Concurrent JSON access errors: {errors}"
    assert len(video_learning._load_index()) == len(original)


if __name__ == "__main__":
    test_admin_update_user_guards()
    print("[PASS] admin_update_user guards (404, whitelist, self-demote, self-lock)")
    test_gamification_anti_farming_and_double_spend()
    print("[PASS] gamification anti-farming (clamp + 429 cooldown) & concurrent double-spend lock")
    test_smart_pdf_in_flight_prevents_duplicate_gemini_calls()
    print("[PASS] smart_pdf in-flight lock prevents duplicate Gemini calls (200/200 distinct pages & 200/409 specific)")
    test_srs_sm2_separates_again_and_hard_with_ease_factor()
    print("[PASS] SRS SM-2 Ease Factor separates Quên (0) vs Khó (1)")
    test_video_index_atomic_concurrent_access()
    print("[PASS] video_learning atomic concurrent JSON index I/O")
    print("ALL 5 SECURITY & CONCURRENCY TEST SUITES PASSED!")
