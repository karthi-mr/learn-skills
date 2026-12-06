"""Note creation, auditing and the slow sources."""

import asyncio

from schemas import NoteIn
from store import AUDIT, NOTES


def audit(note_id: int):
    AUDIT.append({"action": "created", "note_id": note_id})


def _create(note: NoteIn) -> dict:
    note_id = len(NOTES) + 1
    NOTES[note_id] = {"id": note_id, **note.model_dump()}
    return NOTES[note_id]


async def fetch_source(name: str) -> dict:
    await asyncio.sleep(0.5)
    return {"name": name, "ok": True}
