from fastapi import Depends, HTTPException, status

from app.core.auth import get_current_user
from app.models.user import User


def require_role(*allowed_roles: str):
    def checker(
        current_user: User = Depends(get_current_user),
    ) -> User:
        user_role = (
            current_user.role
            or "student"
        ).strip().lower()

        normalized_roles = {
            role.strip().lower()
            for role in allowed_roles
        }

        if user_role not in normalized_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không có quyền truy cập chức năng này.",
            )

        return current_user

    return checker


require_teacher = require_role(
    "teacher",
    "admin",
)

require_admin = require_role(
    "admin",
)
