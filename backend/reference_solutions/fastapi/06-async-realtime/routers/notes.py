"""Note, audit and attachment endpoints."""

from fastapi import APIRouter, BackgroundTasks, HTTPException, UploadFile
from schemas import NoteIn
from services import _create, audit
from store import ALLOWED, AUDIT, MAX_BYTES, NOTES

router = APIRouter()


@router.post("/notes", status_code=201)
async def create_note(note: NoteIn, background: BackgroundTasks):
    created = _create(note)
    background.add_task(audit, created["id"])
    return created


@router.get("/notes")
async def list_notes():
    return list(NOTES.values())


@router.get("/audit")
async def get_audit():
    return AUDIT


@router.post("/notes/{note_id}/attachments", status_code=201)
async def upload(note_id: int, file: UploadFile):
    if note_id not in NOTES:
        raise HTTPException(404, "Note not found")
    if file.content_type not in ALLOWED:
        raise HTTPException(415, f"Unsupported type {file.content_type}")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File too large")
    return {"note_id": note_id, "filename": file.filename, "size": len(data), "content_type": file.content_type}
