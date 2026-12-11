"""Resilient Inventory API — one JSON error format, request ids and timing."""

import re
import time
import uuid

from flask import Flask, abort, g, request

from errors import register_error_handlers
from inventory import ITEMS, get_item, reserve

SAFE_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")

app = Flask(__name__)
app.json.sort_keys = False
register_error_handlers(app)


@app.before_request
def start_request():
    incoming = request.headers.get("X-Request-ID", "")
    g.request_id = incoming if SAFE_ID.match(incoming) else uuid.uuid4().hex
    g.started = time.perf_counter()


@app.after_request
def finish_request(response):
    response.headers["X-Request-ID"] = g.get("request_id", "")
    started = g.get("started", time.perf_counter())
    response.headers["X-Response-Time"] = f"{(time.perf_counter() - started) * 1000:.1f}ms"
    return response


@app.get("/items")
def list_items():
    return list(ITEMS.values())


@app.get("/items/<sku>")
def show_item(sku):
    return get_item(ITEMS, sku)


@app.post("/items/<sku>/reserve")
def reserve_item(sku):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400)
    return reserve(ITEMS, sku, data.get("quantity"))


@app.get("/boom")
def boom():
    raise RuntimeError("database password is hunter2")
