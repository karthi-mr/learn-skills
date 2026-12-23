"""The table of exports. Leave this file as it is. (A real service would use a database.)"""

import threading
from datetime import datetime, timezone

_rows, _lock = {}, threading.RLock()


def create(customer, month):
    with _lock:
        export_id = max(_rows, default=0) + 1
        _rows[export_id] = {"id": export_id, "customer": customer, "month": month, "status": "queued", "done": 0, "total": None,
                            "error": None, "file": None, "created": datetime.now(timezone.utc)}
        return dict(_rows[export_id])


def get(export_id):
    with _lock:
        return dict(_rows[export_id]) if export_id in _rows else None


def latest(customer, month):
    found = [row for row in everything() if (row["customer"], row["month"]) == (customer, month)]
    return found[-1] if found else None


def everything():
    with _lock:
        return [dict(_rows[export_id]) for export_id in sorted(_rows)]


def change(export_id, allowed, **fields):
    """Change fields if the status is one of `allowed` (None allows every status). True if it was changed."""
    with _lock:
        row = _rows.get(export_id)
        if row is None or (allowed is not None and row["status"] not in allowed):
            return False
        row.update(fields)
        return True


def delete(export_id):
    with _lock:
        _rows.pop(export_id, None)


def reset():
    with _lock:
        _rows.clear()
