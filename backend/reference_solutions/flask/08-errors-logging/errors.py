"""The API's exceptions and the handlers that turn every error into one JSON format."""

from flask import g
from werkzeug.exceptions import HTTPException


class APIError(Exception):
    status_code = 400

    def __init__(self, message):
        super().__init__(message)
        self.message = message

    def to_dict(self):
        return {"error": self.message, "status": self.status_code}


class NotFoundError(APIError):
    status_code = 404


class OutOfStockError(APIError):
    status_code = 409

    def __init__(self, message, available):
        super().__init__(message)
        self.available = available

    def to_dict(self):
        return {**super().to_dict(), "available": self.available}


class ValidationError(APIError):
    status_code = 422

    def __init__(self, details):
        super().__init__("Validation failed")
        self.details = details

    def to_dict(self):
        return {**super().to_dict(), "details": self.details}


def _with_id(body):
    body["request_id"] = g.get("request_id")
    return body


def register_error_handlers(app):
    """APIError → its status; HTTPException → its code; anything else → 500 (logged)."""

    @app.errorhandler(APIError)
    def api_error(e):
        return _with_id(e.to_dict()), e.status_code

    @app.errorhandler(HTTPException)
    def http_error(e):
        response = e.get_response()          # keeps headers such as Allow
        body = _with_id({"error": e.name, "status": e.code})
        return body, e.code, {k: v for k, v in response.headers.items() if k.lower() == "allow"}

    @app.errorhandler(Exception)
    def unexpected(e):
        app.logger.exception("Unhandled error (request id %s)", g.get("request_id"))
        return _with_id({"error": "Internal server error", "status": 500}), 500
