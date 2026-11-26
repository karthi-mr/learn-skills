from pydantic import BaseModel, Field, HttpUrl


class BookmarkIn(BaseModel):
    url: HttpUrl
    title: str = Field(min_length=1, max_length=200)
    tags: list[str] = []


class BookmarkOut(BookmarkIn):
    id: int
