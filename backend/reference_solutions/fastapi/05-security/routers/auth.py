"""Register and log in."""

from typing import Annotated

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from schemas import RegisterIn, UserOut
from security import create_token
from storage import USERS

router = APIRouter()


@router.post("/auth/register", response_model=UserOut, status_code=201)
def register(body: RegisterIn):
    if body.username in USERS:
        raise HTTPException(409, "Username already taken")
    hashed = bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode()
    user = {"id": len(USERS) + 1, "username": body.username, "email": body.email, "role": "user", "hashed_password": hashed}
    USERS[body.username] = user
    return user


@router.post("/auth/token")
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()]):
    user = USERS.get(form.username)
    if not user or not bcrypt.checkpw(form.password.encode(), user["hashed_password"].encode()):
        raise HTTPException(401, "Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    return {"access_token": create_token(user["username"]), "token_type": "bearer"}
