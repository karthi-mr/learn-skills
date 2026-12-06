"""The live notes WebSocket."""

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError
from schemas import NoteIn
from services import _create, audit

router = APIRouter()


@router.websocket("/ws/notes")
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
