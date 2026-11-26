from typing import Annotated

from fastapi import Depends, Header, HTTPException

from app.config import Settings, get_settings
from app.services.bookmarks import _STORE, BookmarkService

SettingsDep = Annotated[Settings, Depends(get_settings)]


def require_api_key(settings: SettingsDep, x_api_key: Annotated[str | None, Header()] = None):
    if x_api_key != settings.api_key:
        raise HTTPException(401, "Invalid or missing API key")


class Pagination:
    def __init__(self, settings: SettingsDep, skip: int = 0, limit: int = 10):
        if limit > settings.max_page_size:
            raise HTTPException(400, f"limit must be <= {settings.max_page_size}")
        self.skip, self.limit = skip, limit


def get_bookmark_service() -> BookmarkService:
    return BookmarkService(_STORE)
