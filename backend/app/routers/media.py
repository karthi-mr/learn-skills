"""Pictures in lessons built in the app: admins upload them in the course builder (routers/admin.py
upload_image), anyone can load them here — lessons are public to everyone enrolled, and the ids are random."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import CourseImage

router = APIRouter(prefix="/api/media", tags=["media"])

MAX_IMAGE_BYTES = 2 * 1024 * 1024
_SIGNATURES = (
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
)


def sniff_image(data: bytes) -> str | None:
    """The image type from the file's own first bytes (PNG, JPEG, GIF, WebP) — never from its name or the browser's
    claim. SVG is refused: it can carry scripts."""
    for sig, kind in _SIGNATURES:
        if data.startswith(sig):
            return kind
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


@router.get("/{image_id}")
def get_image(image_id: str, db: Annotated[Session, Depends(get_db)]):
    img = db.get(CourseImage, image_id) if len(image_id) == 32 and image_id.isalnum() else None
    if img is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found")
    return Response(img.data, media_type=img.content_type, headers={
        "Cache-Control": "public, max-age=31536000, immutable",      # an id never points at other bytes
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
    })
