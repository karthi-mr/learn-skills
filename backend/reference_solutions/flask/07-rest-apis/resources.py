"""The task resources, as MethodView classes."""

from flask import request, url_for
from flask.views import MethodView

from validation import validate_task

TASKS = {}          # id → task
SORTABLE = {"id", "title", "priority", "status"}


def json_object():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else None


def bounded_int(name, default, low, high):
    raw = request.args.get(name, str(default))
    if not raw.isdecimal() or len(raw) > 10 or not low <= int(raw) <= high:
        return None
    return int(raw)


def not_found():
    return {"error": "Task not found"}, 404


def invalid(errors):
    return {"error": "Validation failed", "details": errors}, 422


class TaskList(MethodView):
    def get(self):
        items = sorted(TASKS.values(), key=lambda t: t["id"])
        if status := request.args.get("status"):
            items = [t for t in items if t["status"] == status]
        if tag := request.args.get("tag"):
            items = [t for t in items if tag.strip().lower() in t["tags"]]
        sort = request.args.get("sort", "id")
        field = sort[1:] if sort.startswith("-") else sort
        if field not in SORTABLE:
            return {"error": "Invalid sort field"}, 400
        items = sorted(items, key=lambda t: t[field], reverse=sort.startswith("-"))
        limit, offset = bounded_int("limit", 20, 1, 100), bounded_int("offset", 0, 0, 10**9)
        if limit is None or offset is None:
            return {"error": "limit must be 1-100 and offset must be 0 or more"}, 400
        body = {"items": items[offset:offset + limit], "total": len(items), "limit": limit, "offset": offset}
        return body, 200, {"X-Total-Count": str(len(items))}

    def post(self):
        data = json_object()
        if data is None:
            return {"error": "Request body must be a JSON object"}, 400
        clean, errors = validate_task(data)
        if errors:
            return invalid(errors)
        task = {"id": max(TASKS, default=0) + 1, **clean}
        TASKS[task["id"]] = task
        return task, 201, {"Location": url_for(".task_item", task_id=task["id"])}


class TaskItem(MethodView):
    def get(self, task_id):
        return TASKS[task_id] if task_id in TASKS else not_found()

    def put(self, task_id):
        if task_id not in TASKS:
            return not_found()
        data = json_object()
        if data is None:
            return {"error": "Request body must be a JSON object"}, 400
        clean, errors = validate_task(data)
        if errors:
            return invalid(errors)
        TASKS[task_id] = {"id": task_id, **clean}
        return TASKS[task_id]

    def patch(self, task_id):
        if task_id not in TASKS:
            return not_found()
        data = json_object()
        if data is None:
            return {"error": "Request body must be a JSON object"}, 400
        clean, errors = validate_task(data, partial=True)
        if errors:
            return invalid(errors)
        TASKS[task_id].update(clean)
        return TASKS[task_id]

    def delete(self, task_id):
        if TASKS.pop(task_id, None) is None:
            return not_found()
        return "", 204
