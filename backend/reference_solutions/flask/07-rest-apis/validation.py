"""Validation for task payloads — plain Python, easy to unit-test."""

STATUSES = ("todo", "doing", "done")
FIELDS = {"title", "status", "priority", "tags"}


def validate_task(data, partial=False):
    clean, errors = {}, {}
    for field in sorted(set(data) - FIELDS):
        errors[field] = "Unknown field"

    if "title" in data or not partial:
        title = data.get("title")
        if not isinstance(title, str) or not 1 <= len(title.strip()) <= 100:
            errors["title"] = "Title must be 1 to 100 characters"
        else:
            clean["title"] = title.strip()

    if "status" in data or not partial:
        status = data.get("status", "todo")
        if status not in STATUSES:
            errors["status"] = "Status must be one of: todo, doing, done"
        else:
            clean["status"] = status

    if "priority" in data or not partial:
        priority = data.get("priority", 3)
        if isinstance(priority, bool) or not isinstance(priority, int) or not 1 <= priority <= 5:
            errors["priority"] = "Priority must be an integer from 1 to 5"
        else:
            clean["priority"] = priority

    if "tags" in data or not partial:
        tags = data.get("tags", [])
        if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
            errors["tags"] = "Tags must be a list of strings"
        else:
            clean["tags"] = sorted({t.strip().lower() for t in tags if t.strip()})
    return clean, errors
