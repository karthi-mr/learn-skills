"""Task Tracker REST API (flask --app main run --debug)."""

import secrets

from flask import Blueprint, Flask, current_app, request

from resources import TaskItem, TaskList

app = Flask(__name__)
app.config["API_KEY"] = "dev-key-123"
app.config["CORS_ORIGINS"] = {"https://app.example.com"}
app.json.sort_keys = False

api = Blueprint("api", __name__, url_prefix="/api/v1")
api.add_url_rule("/tasks", view_func=TaskList.as_view("task_list"))
api.add_url_rule("/tasks/<int:task_id>", view_func=TaskItem.as_view("task_item"))


@api.before_request
def require_key_for_writes():
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return None
    sent = request.headers.get("X-API-Key", "")
    if not secrets.compare_digest(sent.encode(), current_app.config["API_KEY"].encode()):
        return {"error": "Invalid or missing API key"}, 401
    return None


app.register_blueprint(api)


@app.after_request
def add_cors(response):
    origin = request.headers.get("Origin")
    if origin in current_app.config["CORS_ORIGINS"]:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, X-API-Key"
        response.headers["Vary"] = "Origin"
    return response
