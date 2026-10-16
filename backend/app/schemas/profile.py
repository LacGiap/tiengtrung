from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class OnboardingRequest(BaseModel):
    current_level: str = Field(
        min_length=2,
        max_length=50,
    )

    target_level: str = Field(
        min_length=2,
        max_length=50,
    )

    learning_goal: str = Field(
        min_length=3,
        max_length=500,
    )

    daily_minutes: int = Field(
        ge=10,
        le=300,
    )

    main_focus: str = Field(
        min_length=2,
        max_length=50,
    )


class ProfileResponse(BaseModel):
    id: int
    user_id: int

    current_level: str | None
    target_level: str | None
    learning_goal: str | None
    daily_minutes: int | None
    main_focus: str | None

    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(
        from_attributes=True
    )