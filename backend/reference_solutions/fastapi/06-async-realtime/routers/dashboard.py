"""The concurrent dashboard."""

import asyncio

from fastapi import APIRouter
from services import fetch_source

router = APIRouter()


@router.get("/dashboard")
async def dashboard():
    sources = await asyncio.gather(fetch_source("notes"), fetch_source("users"), fetch_source("stats"))
    return {"sources": sources}
