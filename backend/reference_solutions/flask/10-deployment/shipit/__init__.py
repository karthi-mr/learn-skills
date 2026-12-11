"""create_app(env=None, overrides=None): a production-ready Flask service."""

import os

from flask import Flask, request
from werkzeug.middleware.proxy_fix import ProxyFix

from .config import CONFIGS

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": "default-src 'self'",
}


def create_app(env=None, overrides=None):
    env = env or os.environ.get("APP_ENV", "development")
    if env not in CONFIGS:
        raise ValueError(f"Unknown environment {env!r}")

    app = Flask(__name__)
    app.json.sort_keys = False
    app.config.from_object(CONFIGS[env])
    app.config.from_prefixed_env()
    if overrides:
        app.config.update(overrides)
    if not app.config.get("SECRET_KEY"):
        raise RuntimeError("SECRET_KEY must be set (FLASK_SECRET_KEY) in production")
    app.config["ENV_NAME"] = env

    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)

    @app.after_request
    def security_headers(response):
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    @app.get("/healthz")
    def healthz():
        return {"status": "ok"}

    @app.get("/readyz")
    def readyz():
        checks = {"config": "ok" if app.config.get("SECRET_KEY") else "failing"}
        ready = all(v == "ok" for v in checks.values())
        return {"status": "ready" if ready else "not ready", "checks": checks}, 200 if ready else 503

    @app.get("/version")
    def version():
        return {"version": app.config["VERSION"], "env": app.config["ENV_NAME"]}

    @app.get("/whoami")
    def whoami():
        return {"scheme": request.scheme, "remote_addr": request.remote_addr}

    return app
