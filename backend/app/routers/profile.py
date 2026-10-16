from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import get_db
from app.models.user import User
from app.models.user_profile import UserProfile
from app.schemas.profile import (
    OnboardingRequest,
    ProfileResponse,
)


router = APIRouter(
    prefix="/profile",
    tags=["Hồ sơ học tập"],
)


@router.post(
    "/onboarding",
    response_model=ProfileResponse,
)
def save_onboarding(
    data: OnboardingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.scalar(
        select(UserProfile).where(
            UserProfile.user_id == current_user.id
        )
    )

    if profile is None:
        profile = UserProfile(
            user_id=current_user.id,
            current_level=data.current_level,
            target_level=data.target_level,
            learning_goal=data.learning_goal,
            daily_minutes=data.daily_minutes,
            main_focus=data.main_focus,
        )

        db.add(profile)

    else:
        profile.current_level = data.current_level
        profile.target_level = data.target_level
        profile.learning_goal = data.learning_goal
        profile.daily_minutes = data.daily_minutes
        profile.main_focus = data.main_focus

    db.commit()
    db.refresh(profile)

    return profile


@router.get(
    "/me",
    response_model=ProfileResponse,
)
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.scalar(
        select(UserProfile).where(
            UserProfile.user_id == current_user.id
        )
    )

    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bạn chưa hoàn thành hồ sơ học tập",
        )

    return profile