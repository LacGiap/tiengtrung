from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class UserGamification(Base):
    __tablename__ = "user_gamification"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )

    # Spendable Koala Coins + Weekly Leaderboard Coins
    coins: Mapped[int] = mapped_column(Integer, default=350, nullable=False)
    weekly_coins: Mapped[int] = mapped_column(Integer, default=120, nullable=False)
    week_key: Mapped[str] = mapped_column(String(20), default="", nullable=False)

    # Daily Login Streak
    streak_days: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    best_streak: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    last_checkin_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    checkin_history_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)

    # Equipped & Owned Koala Skins
    equipped_skin: Mapped[str] = mapped_column(String(50), default="student", nullable=False)
    unlocked_skins_json: Mapped[str] = mapped_column(
        Text,
        default='["student"]',
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class GamificationRewardLog(Base):
    """Server-side ledger enforcing daily coin caps and anti-farming cooldowns."""

    __tablename__ = "gamification_reward_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    source: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    day_key: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )
