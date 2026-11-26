from app.schemas import BookmarkIn, BookmarkOut


class BookmarkNotFound(Exception):
    def __init__(self, bookmark_id: int):
        self.bookmark_id = bookmark_id


_STORE: dict[int, BookmarkOut] = {}


class BookmarkService:
    def __init__(self, store: dict[int, BookmarkOut]):
        self.store = store

    def create(self, data: BookmarkIn) -> BookmarkOut:
        bookmark = BookmarkOut(id=max(self.store, default=0) + 1, **data.model_dump())
        self.store[bookmark.id] = bookmark
        return bookmark

    def list(self, tag: str | None, skip: int, limit: int) -> list[BookmarkOut]:
        items = [b for b in self.store.values() if tag is None or tag in b.tags]
        return items[skip : skip + limit]

    def get(self, bookmark_id: int) -> BookmarkOut:
        if bookmark_id not in self.store:
            raise BookmarkNotFound(bookmark_id)
        return self.store[bookmark_id]

    def delete(self, bookmark_id: int) -> None:
        self.get(bookmark_id)
        del self.store[bookmark_id]
