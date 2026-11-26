import asyncio
import time

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError

app = FastAPI(title="Live Notes API")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["*"], allow_headers=["*"])

NOTES: dict[int, dict] = {}
AUDIT: list[dict] = []
ALLOWED = {"text/plain", "image/png"}
MAX_BYTES = 1024 * 1024


@app.middleware("http")
async def process_time(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Process-Time"] = f"{time.perf_counter() - start:.5f}"
    return response


class NoteIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = ""


def audit(note_id: int):
    AUDIT.append({"action": "created", "note_id": note_id})


def _create(note: NoteIn) -> dict:
    note_id = len(NOTES) + 1
    NOTES[note_id] = {"id": note_id, **note.model_dump()}
    return NOTES[note_id]


async def fetch_source(name: str) -> dict:
    await asyncio.sleep(0.5)
    return {"name": name, "ok": True}


@app.get("/dashboard")
async def dashboard():
    sources = await asyncio.gather(fetch_source("notes"), fetch_source("users"), fetch_source("stats"))
    return {"sources": sources}


@app.post("/notes", status_code=201)
async def create_note(note: NoteIn, background: BackgroundTasks):
    created = _create(note)
    background.add_task(audit, created["id"])
    return created


@app.get("/notes")
async def list_notes():
    return list(NOTES.values())


@app.get("/audit")
async def get_audit():
    return AUDIT


@app.post("/notes/{note_id}/attachments", status_code=201)
async def upload(note_id: int, file: UploadFile):
    if note_id not in NOTES:
        raise HTTPException(404, "Note not found")
    if file.content_type not in ALLOWED:
        raise HTTPException(415, f"Unsupported type {file.content_type}")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File too large")
    return {"note_id": note_id, "filename": file.filename, "size": len(data), "content_type": file.content_type}


@app.websocket("/ws/notes")
async def notes_ws(ws: WebSocket):
    await ws.accept()
    try:
        while True:
            raw = await ws.receive_json()
            try:
                msg = NoteIn.model_validate(raw)
            except ValidationError as exc:
                await ws.send_json({"event": "error", "detail": exc.errors(include_url=False, include_context=False)})
                continue
            note = _create(msg)
            audit(note["id"])
            await ws.send_json({"event": "created", "note": note})
    except WebSocketDisconnect:
        pass
