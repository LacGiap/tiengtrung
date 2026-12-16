import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import Base, engine, get_db
from app.models.gamification import GamificationRewardLog, UserGamification
from app.models.user import User

# Auto-create gamification tables if they do not exist yet
try:
    Base.metadata.create_all(
        bind=engine,
        tables=[UserGamification.__table__, GamificationRewardLog.__table__],
    )
except Exception:
    pass

# Server-side anti-farming policy for client-initiated /gamification/reward claims
REWARD_CAPS_BY_SOURCE: dict[str, int] = {
    "lesson": 50,
    "review": 30,
    "srs": 30,
    "flashcard": 30,
    "game": 40,
    "typing": 40,
    "duck": 40,
    "hunter": 40,
    "spear": 40,
    "milktea": 40,
    "speaking": 35,
    "video": 35,
    "exam": 60,
}
DEFAULT_SOURCE_CAP = 20
REWARD_COOLDOWN_SECONDS = 10
MAX_DAILY_ACTIVITY_COINS = 300

router = APIRouter(prefix="/gamification", tags=["Chuỗi ngày, Xu & Skin Koala"])

KOALA_SKINS_CATALOG: list[dict[str, Any]] = [
    {
        "id": "default",
        "name": "小语 Nguyên bản 3D",
        "tier": "starter",
        "tier_label": "★ Mặc định",
        "price": 0,
        "bg": "#e6f4f1",
        "description": "Mô hình 3D Koala 小语 nguyên bản cử động tương tác trực tiếp.",
    },
    {
        "id": "student",
        "name": "Học trò chăm chỉ",
        "tier": "starter",
        "tier_label": "★ Khởi đầu",
        "price": 100,
        "bg": "#dff5ea",
        "description": "Trang phục học sinh gương mẫu đi kèm giáo trình HSK 1.",
    },
    {
        "id": "graduate",
        "name": "Tân cử nhân",
        "tier": "common",
        "tier_label": "★ Thường",
        "price": 300,
        "bg": "#e4dff8",
        "description": "Áo cử nhân vinh danh khi chinh phục từ vựng tiếng Trung.",
    },
    {
        "id": "hoodie",
        "name": "Hoodie đường phố",
        "tier": "common",
        "tier_label": "★ Thường",
        "price": 300,
        "bg": "#ebd9f7",
        "description": "Áo hoodie tím năng động kèm tai nghe và ly trà sữa trân châu.",
    },
    {
        "id": "chef",
        "name": "Đầu bếp mì",
        "tier": "common",
        "tier_label": "★ Thường",
        "price": 300,
        "bg": "#f9f1dc",
        "description": "Đầu bếp Koala chuyên nấu mì trường thọ chuẩn vị Trung Hoa.",
    },
    {
        "id": "boss",
        "name": "Sếp nhí",
        "tier": "rare",
        "tier_label": "★★ Hiếm",
        "price": 700,
        "bg": "#fce1cc",
        "description": "Vest tổng tài lịch lãm cùng kính gọng vàng và ly cà phê sáng.",
    },
    {
        "id": "hanfu",
        "name": "Hán phục",
        "tier": "rare",
        "tier_label": "★★ Hiếm",
        "price": 700,
        "bg": "#f5e6cf",
        "description": "Hán phục đỏ thêu kim tuyến cổ phong cùng quạt xếp thư pháp.",
    },
    {
        "id": "qipao",
        "name": "Sườn xám hoa",
        "tier": "rare",
        "tier_label": "★★ Hiếm",
        "price": 700,
        "bg": "#fcdce3",
        "description": "Sườn xám hoa đào duyên dáng kèm quạt tròn cung đình.",
    },
    {
        "id": "panda",
        "name": "Gấu trúc tròn",
        "tier": "epic",
        "tier_label": "★★★ Sử thi",
        "price": 1200,
        "bg": "#d8f0cb",
        "description": "Cosplay quốc bảo Gấu Trúc Tứ Xuyên ôm cành trúc xanh.",
    },
    {
        "id": "tet",
        "name": "Tết sum vầy",
        "tier": "epic",
        "tier_label": "★★★ Sử thi",
        "price": 1200,
        "bg": "#fdefb2",
        "description": "Áo Đường trang đỏ rực rỡ đón Xuân cùng phong bao lì xì may mắn.",
    },
    {
        "id": "wizard",
        "name": "Phù thủy chữ Hán",
        "tier": "epic",
        "tier_label": "★★★ Sử thi",
        "price": 1200,
        "bg": "#dec8f8",
        "description": "Áo choàng phép thuật ngàn sao giúp nhớ chữ Hán chỉ sau 1 lần đọc.",
    },
    {
        "id": "astronaut",
        "name": "Phi hành gia",
        "tier": "epic",
        "tier_label": "★★★ Sử thi",
        "price": 1200,
        "bg": "#cceafa",
        "description": "Bộ giáp phi hành gia du hành vũ trụ tiếng Trung.",
    },
    {
        "id": "champion",
        "name": "Vương miện Top 1",
        "tier": "honor",
        "tier_label": "👑 Vinh danh",
        "price": 1500,
        "bg": "#edd182",
        "description": "Vòng nguyệt quế vàng, áo choàng quán quân và cúp vô địch bảng xếp hạng.",
    },
]

SKIN_MAP: dict[str, dict[str, Any]] = {item["id"]: item for item in KOALA_SKINS_CATALOG}


def _current_week_key(d: date | None = None) -> str:
    today = d or date.today()
    iso_year, iso_week, _ = today.isocalendar()
    return f"{iso_year}-W{iso_week:02d}"


def _parse_json_list(raw: str | None, fallback: list[str]) -> list[str]:
    if not raw:
        return list(fallback)
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except Exception:
        pass
    return list(fallback)


def get_or_create_gamification(
    db: Session,
    user_id: int,
    auto_checkin: bool = True,
    for_update: bool = False,
) -> tuple[UserGamification, int]:
    """
    Returns (UserGamification row, streak_bonus_awarded_now).
    Automatically performs daily login check-in and weekly coin bucket rollover.
    When `for_update=True`, acquires a PostgreSQL row-level lock (`SELECT ... FOR UPDATE`)
    to guarantee atomic balance updates and prevent double-spend races.
    """
    stmt = select(UserGamification).where(UserGamification.user_id == user_id)
    if for_update:
        stmt = stmt.with_for_update()
    row = db.scalar(stmt)
    today = date.today()
    today_str = today.isoformat()
    yesterday_str = (today - timedelta(days=1)).isoformat()
    wk = _current_week_key(today)
    streak_bonus = 0

    if not row:
        row = UserGamification(
            user_id=user_id,
            coins=400,
            weekly_coins=150,
            week_key=wk,
            streak_days=1,
            best_streak=1,
            last_checkin_date=today_str,
            checkin_history_json=json.dumps([today_str]),
            equipped_skin="student",
            unlocked_skins_json=json.dumps(["default", "student"]),
        )
        db.add(row)
        try:
            db.flush()
            if not for_update:
                db.commit()
                db.refresh(row)
            return row, 30
        except IntegrityError:
            db.rollback()
            row = db.scalar(stmt)
            if not row:
                raise

    dirty = False

    # Weekly leaderboard reset on new ISO week
    if row.week_key != wk:
        row.week_key = wk
        row.weekly_coins = 0
        dirty = True

    # Ensure starter skins are always unlocked
    unlocked = _parse_json_list(row.unlocked_skins_json, ["default", "student"])
    for starter_id in ("default", "student"):
        if starter_id not in unlocked:
            unlocked.append(starter_id)
            row.unlocked_skins_json = json.dumps(unlocked)
            dirty = True

    if auto_checkin and row.last_checkin_date != today_str:
        history = _parse_json_list(row.checkin_history_json, [])
        if row.last_checkin_date == yesterday_str:
            row.streak_days = max(1, (row.streak_days or 0) + 1)
        else:
            row.streak_days = 1

        row.best_streak = max(row.best_streak or 1, row.streak_days)
        row.last_checkin_date = today_str
        if today_str not in history:
            history.append(today_str)
        # Keep last 21 days
        row.checkin_history_json = json.dumps(sorted(set(history))[-21:])

        streak_bonus = 20 + min(row.streak_days * 5, 30)
        row.coins = (row.coins or 0) + streak_bonus
        row.weekly_coins = (row.weekly_coins or 0) + streak_bonus
        dirty = True

    if dirty and not for_update:
        db.commit()
        db.refresh(row)

    return row, streak_bonus


def award_user_coins(db: Session, user_id: int, amount: int) -> UserGamification:
    """Trusted server-side coin grant using row-level locking."""
    safe_amount = max(0, min(amount, 200))
    row, _ = get_or_create_gamification(db, user_id, auto_checkin=True, for_update=True)
    if safe_amount > 0:
        row.coins = (row.coins or 0) + safe_amount
        row.weekly_coins = (row.weekly_coins or 0) + safe_amount
    db.commit()
    db.refresh(row)
    return row


def _build_week_strip(history_dates: list[str]) -> list[dict[str, Any]]:
    today = date.today()
    monday = today - timedelta(days=today.weekday())
    labels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
    history_set = set(history_dates)
    days = []
    for i in range(7):
        d = monday + timedelta(days=i)
        d_str = d.isoformat()
        days.append(
            {
                "label": labels[i],
                "date": d_str,
                "checked": d_str in history_set or d == today,
                "is_today": d == today,
            }
        )
    return days


def _serialize_state(row: UserGamification, streak_bonus: int = 0) -> dict[str, Any]:
    unlocked = _parse_json_list(row.unlocked_skins_json, ["student"])
    history = _parse_json_list(row.checkin_history_json, [])
    return {
        "coins": row.coins,
        "weekly_coins": row.weekly_coins,
        "week_key": row.week_key,
        "streak_days": row.streak_days,
        "best_streak": row.best_streak,
        "last_checkin_date": row.last_checkin_date,
        "streak_bonus_claimed": streak_bonus,
        "week_strip": _build_week_strip(history),
        "equipped_skin": row.equipped_skin if row.equipped_skin in SKIN_MAP else "student",
        "unlocked_skins": unlocked,
        "skins_catalog": KOALA_SKINS_CATALOG,
    }


class RewardRequest(BaseModel):
    source: str = Field(default="game", max_length=40)
    amount: int = Field(default=30, ge=1, le=300)
    reason: str | None = Field(default=None, max_length=120)


class SkinActionRequest(BaseModel):
    skin_id: str = Field(min_length=1, max_length=50)


@router.get("/me")
def get_my_gamification(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row, streak_bonus = get_or_create_gamification(db, current_user.id, auto_checkin=True)
    return _serialize_state(row, streak_bonus)


@router.post("/reward")
def claim_activity_reward(
    data: RewardRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    source_key = (data.source or "game").strip().lower()[:40] or "game"
    source_cap = REWARD_CAPS_BY_SOURCE.get(source_key, DEFAULT_SOURCE_CAP)
    requested = min(int(data.amount), source_cap)

    # Lock the user's gamification row first to serialize concurrent reward claims.
    row, _ = get_or_create_gamification(db, current_user.id, auto_checkin=True, for_update=True)

    now_utc = datetime.now(timezone.utc)
    today_key = date.today().isoformat()

    # 1. Per-source anti-spam cooldown
    last_claim = db.scalar(
        select(GamificationRewardLog)
        .where(
            GamificationRewardLog.user_id == current_user.id,
            GamificationRewardLog.source == source_key,
        )
        .order_by(desc(GamificationRewardLog.created_at))
        .limit(1)
    )
    if last_claim is not None and last_claim.created_at is not None:
        last_ts = last_claim.created_at
        if last_ts.tzinfo is None:
            last_ts = last_ts.replace(tzinfo=timezone.utc)
        elapsed = (now_utc - last_ts).total_seconds()
        if elapsed < REWARD_COOLDOWN_SECONDS:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Bạn vừa nhận thưởng hoạt động này. Vui lòng đợi {max(1, int(REWARD_COOLDOWN_SECONDS - elapsed))} giây trước khi nhận tiếp.",
            )

    # 2. Daily activity reward ceiling
    earned_today = int(
        db.scalar(
            select(func.coalesce(func.sum(GamificationRewardLog.amount), 0)).where(
                GamificationRewardLog.user_id == current_user.id,
                GamificationRewardLog.day_key == today_key,
            )
        )
        or 0
    )
    remaining_today = max(0, MAX_DAILY_ACTIVITY_COINS - earned_today)
    if remaining_today <= 0:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Bạn đã đạt giới hạn tối đa {MAX_DAILY_ACTIVITY_COINS} Xu thưởng hoạt động hôm nay. Hẹn gặp lại vào ngày mai nhé!",
        )

    granted = min(requested, remaining_today)
    row.coins = (row.coins or 0) + granted
    row.weekly_coins = (row.weekly_coins or 0) + granted
    db.add(
        GamificationRewardLog(
            user_id=current_user.id,
            source=source_key,
            amount=granted,
            day_key=today_key,
        )
    )
    db.commit()
    db.refresh(row)

    payload = _serialize_state(row, 0)
    payload["awarded"] = granted
    payload["daily_remaining"] = max(0, remaining_today - granted)
    payload["source"] = source_key
    payload["reason"] = data.reason or "Hoàn thành hoạt động học tập"
    return payload


@router.post("/skins/buy")
def buy_koala_skin(
    data: SkinActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    skin = SKIN_MAP.get(data.skin_id)
    if not skin:
        raise HTTPException(status_code=404, detail="Không tìm thấy trang phục Koala này.")

    # Row-level SELECT ... FOR UPDATE prevents concurrent double-spend races.
    row, _ = get_or_create_gamification(db, current_user.id, auto_checkin=True, for_update=True)
    unlocked = _parse_json_list(row.unlocked_skins_json, ["default", "student"])

    if data.skin_id in unlocked:
        row.equipped_skin = data.skin_id
        db.commit()
        db.refresh(row)
        return _serialize_state(row, 0)

    price = int(skin["price"])
    if (row.coins or 0) < price:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Bạn chưa đủ Xu (cần {price} Xu, hiện có {row.coins} Xu). Hãy học bài hoặc chơi game để kiếm thêm Xu nhé!",
        )

    row.coins -= price
    unlocked.append(data.skin_id)
    row.unlocked_skins_json = json.dumps(unlocked)
    row.equipped_skin = data.skin_id
    db.commit()
    db.refresh(row)
    return _serialize_state(row, 0)


@router.post("/skins/equip")
def equip_koala_skin(
    data: SkinActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if data.skin_id not in SKIN_MAP:
        raise HTTPException(status_code=404, detail="Không tìm thấy trang phục Koala này.")

    row, _ = get_or_create_gamification(db, current_user.id, auto_checkin=True, for_update=True)
    unlocked = _parse_json_list(row.unlocked_skins_json, ["default", "student"])
    if data.skin_id not in unlocked:
        db.rollback()
        raise HTTPException(status_code=400, detail="Bạn chưa mở khóa trang phục này.")

    row.equipped_skin = data.skin_id
    db.commit()
    db.refresh(row)
    return _serialize_state(row, 0)


@router.get("/leaderboard")
def get_weekly_coin_leaderboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Ensure current user has a row
    my_row, _ = get_or_create_gamification(db, current_user.id, auto_checkin=True)
    wk = _current_week_key()

    # Query all real users and their gamification rows
    users = db.scalars(select(User).where(User.is_active.is_(True))).all()
    gam_rows = {
        g.user_id: g
        for g in db.scalars(select(UserGamification)).all()
    }

    entries: list[dict[str, Any]] = []
    for u in users:
        g = gam_rows.get(u.id)
        if not g and u.id == current_user.id:
            g = my_row
        weekly_val = g.weekly_coins if (g and g.week_key == wk) else (120 if u.id == current_user.id else 80)
        total_val = g.coins if g else 200
        streak_val = g.streak_days if g else 1
        skin_val = g.equipped_skin if (g and g.equipped_skin in SKIN_MAP) else "student"

        entries.append(
            {
                "user_id": u.id,
                "full_name": u.full_name or u.email.split("@")[0],
                "is_me": u.id == current_user.id,
                "weekly_coins": weekly_val,
                "total_coins": total_val,
                "streak_days": streak_val,
                "equipped_skin": skin_val,
            }
        )

    # Add companion classmate benchmarks if DB has fewer than 7 users so the podium & top 10 look vibrant
    companion_seeds = [
        {"user_id": -101, "full_name": "Minh Anh · HSK 1", "weekly_coins": 540, "total_coins": 1420, "streak_days": 9, "equipped_skin": "hanfu"},
        {"user_id": -102, "full_name": "Trần Hoàng Nam", "weekly_coins": 460, "total_coins": 1150, "streak_days": 7, "equipped_skin": "panda"},
        {"user_id": -103, "full_name": "Lê Khánh Linh", "weekly_coins": 390, "total_coins": 980, "streak_days": 6, "equipped_skin": "qipao"},
        {"user_id": -104, "full_name": "Phạm Quốc Bảo", "weekly_coins": 310, "total_coins": 840, "streak_days": 5, "equipped_skin": "hoodie"},
        {"user_id": -105, "full_name": "Nguyễn Thảo Vy", "weekly_coins": 240, "total_coins": 690, "streak_days": 4, "equipped_skin": "graduate"},
        {"user_id": -106, "full_name": "Đặng Gia Huy", "weekly_coins": 180, "total_coins": 520, "streak_days": 3, "equipped_skin": "chef"},
    ]
    if len(entries) < 7:
        for seed in companion_seeds:
            entries.append({**seed, "is_me": False})

    entries.sort(key=lambda x: (x["weekly_coins"], x["streak_days"], x["total_coins"]), reverse=True)

    my_rank = 1
    for idx, item in enumerate(entries, start=1):
        item["rank"] = idx
        if item["is_me"]:
            my_rank = idx

    return {
        "week_key": wk,
        "my_rank": my_rank,
        "my_weekly_coins": my_row.weekly_coins,
        "my_total_coins": my_row.coins,
        "my_streak_days": my_row.streak_days,
        "my_equipped_skin": my_row.equipped_skin,
        "leaders": entries[:15],
    }
