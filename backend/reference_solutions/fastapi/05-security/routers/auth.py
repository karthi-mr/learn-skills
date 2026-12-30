"""Register and log in."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from schemas import RegisterIn, UserOut
from security import create_token, hash_password, verify_password
from storage import USERS

router = APIRouter()
DUMMY_HASH = hash_password("anything")  # checked for unknown users, so both failures take the same time


@router.post("/auth/register", response_model=UserOut, status_code=201)
def register(body: RegisterIn):
    if body.username in USERS:
        raise HTTPException(409, "Username already taken")
    user = {"id": len(USERS) + 1, "username": body.username, "email": body.email, "role": "user", "hashed_password": hash_password(body.password)}
    USERS[body.username] = user
    return user


@router.post("/auth/token")
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()]):
    user = USERS.get(form.username)
    password_ok = verify_password(form.password, user["hashed_password"] if user else DUMMY_HASH)
    if not user or not password_ok:
        raise HTTPException(401, "Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    return {"access_token": create_token(user["username"]), "token_type": "bearer"}
