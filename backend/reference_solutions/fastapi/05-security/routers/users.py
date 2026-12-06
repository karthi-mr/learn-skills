"""The current user and the admin user list."""

from fastapi import APIRouter, Depends
from schemas import UserOut
from security import CurrentUser, require_admin
from storage import USERS

router = APIRouter()


@router.get("/users/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.get("/admin/users", response_model=list[UserOut], dependencies=[Depends(require_admin)])
def admin_users():
    return list(USERS.values())
