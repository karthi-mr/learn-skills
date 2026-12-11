"""A tiny Flask extension: an in-memory note store whose state lives on each app."""

from flask import current_app


class NoteStore:
    def init_app(self, app):
        app.extensions["note_store"] = {"items": [], "next_id": 1}

    @property
    def _state(self):
        return current_app.extensions["note_store"]

    def all(self):
        return list(self._state["items"])

    def add(self, text, owner):
        state = self._state
        note = {"id": state["next_id"], "text": text, "owner": owner}
        state["next_id"] += 1
        state["items"].append(note)
        return note

    def get(self, note_id):
        return next((n for n in self._state["items"] if n["id"] == note_id), None)

    def delete(self, note_id):
        note = self.get(note_id)
        if note is None:
            return False
        self._state["items"].remove(note)
        return True


store = NoteStore()
