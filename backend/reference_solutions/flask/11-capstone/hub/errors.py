from werkzeug.exceptions import HTTPException


def register_error_handlers(app):
    @app.errorhandler(HTTPException)
    def http_error(e):
        body = {"error": e.description if getattr(e, "json_message", False) else e.name, "status": e.code}
        return body, e.code

    @app.errorhandler(Exception)
    def unexpected(e):
        app.logger.exception("Unhandled error")
        return {"error": "Internal Server Error", "status": 500}, 500
