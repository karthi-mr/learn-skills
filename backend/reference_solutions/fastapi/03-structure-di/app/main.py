from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers import bookmarks, health
from app.services.bookmarks import BookmarkNotFound


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name)
    app.include_router(health.router)
    app.include_router(bookmarks.router, prefix="/api/v1")

    @app.exception_handler(BookmarkNotFound)
    async def not_found(request: Request, exc: BookmarkNotFound):
        return JSONResponse(status_code=404, content={"detail": f"Bookmark {exc.bookmark_id} not found"})

    return app


app = create_app()
