from typing import Annotated

from fastapi import APIRouter, Depends

from app.dependencies import Pagination, get_bookmark_service, require_api_key
from app.schemas import BookmarkIn, BookmarkOut
from app.services.bookmarks import BookmarkService

router = APIRouter(prefix="/bookmarks", tags=["bookmarks"], dependencies=[Depends(require_api_key)])
Service = Annotated[BookmarkService, Depends(get_bookmark_service)]


@router.post("", response_model=BookmarkOut, status_code=201)
def create(data: BookmarkIn, svc: Service):
    return svc.create(data)


@router.get("", response_model=list[BookmarkOut])
def list_bookmarks(svc: Service, page: Annotated[Pagination, Depends()], tag: str | None = None):
    return svc.list(tag, page.skip, page.limit)


@router.get("/{bookmark_id}", response_model=BookmarkOut)
def get_one(bookmark_id: int, svc: Service):
    return svc.get(bookmark_id)


@router.delete("/{bookmark_id}", status_code=204)
def delete(bookmark_id: int, svc: Service):
    svc.delete(bookmark_id)
