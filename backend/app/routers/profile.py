import base64
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError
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

AVATAR_DIR = Path(__file__).resolve().parents[2] / "storage" / "avatars"
MAX_AVATAR_BYTES = 5 * 1024 * 1024


def avatar_response(content: bytes):
    return {"avatar": "data:image/png;base64," + base64.b64encode(content).decode("ascii")}


@router.get("/avatar")
def get_avatar(current_user: User = Depends(get_current_user)):
    try:
        return avatar_response((AVATAR_DIR / f"{current_user.id}.png").read_bytes())
    except FileNotFoundError:
        return {"avatar": None}


@router.put("/avatar")
def upload_avatar(file: UploadFile, current_user: User = Depends(get_current_user)):
    content = file.file.read(MAX_AVATAR_BYTES + 1)
    if len(content) > MAX_AVATAR_BYTES:
        raise HTTPException(413, "Ảnh đại diện tối đa 5 MB.")
    try:
        with Image.open(BytesIO(content), formats=["PNG", "JPEG", "WEBP"]) as source:
            if source.width * source.height > 24_000_000:
                raise HTTPException(422, "Ảnh quá lớn. Hãy chọn ảnh dưới 24 megapixel.")
            image = ImageOps.fit(ImageOps.exif_transpose(source).convert("RGBA"), (256, 256),
                                 method=Image.Resampling.LANCZOS)
            image.info.clear()
            encoded = BytesIO()
            image.save(encoded, format="PNG")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Ảnh không đọc được. Hãy chọn ảnh JPG, PNG hoặc WebP.") from exc

    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=AVATAR_DIR, delete=False) as temp:
        pending = Path(temp.name)
    try:
        pending.write_bytes(encoded.getvalue())
        pending.replace(AVATAR_DIR / f"{current_user.id}.png")
    finally:
        pending.unlink(missing_ok=True)
    return avatar_response(encoded.getvalue())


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
