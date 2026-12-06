"""In-memory notes, the audit log and upload limits."""

NOTES: dict[int, dict] = {}
AUDIT: list[dict] = []

ALLOWED = {"text/plain", "image/png"}
MAX_BYTES = 1024 * 1024
