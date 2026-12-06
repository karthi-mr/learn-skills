"""Cursor pagination."""

import base64
import binascii
import json


def encode_cursor(data: dict) -> str:
    raw = json.dumps(data, separators=(",", ":"), sort_keys=True).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str) -> dict:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        data = json.loads(raw)
    except (binascii.Error, ValueError, UnicodeDecodeError) as exc:
        raise ValueError("invalid cursor") from exc
    if not isinstance(data, dict):
        raise ValueError("invalid cursor")
    return data


def paginate(items: list[dict], limit: int, cursor: str | None = None) -> tuple[list[dict], str | None]:
    if limit < 1:
        raise ValueError("limit must be >= 1")
    after = decode_cursor(cursor).get("after") if cursor else None
    remaining = [x for x in items if after is None or x["id"] > after]
    page = remaining[:limit]
    next_cursor = encode_cursor({"after": page[-1]["id"]}) if len(remaining) > limit else None
    return page, next_cursor
