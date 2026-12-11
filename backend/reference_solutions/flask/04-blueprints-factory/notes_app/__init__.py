"""The application factory."""

from flask import Flask

from .config import Config
from .store import store


def create_app(test_config=None):
    """Build a new app: defaults from Config, then test_config overrides, the store, both blueprints."""
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.from_mapping(test_config)
    store.init_app(app)

    from . import api, pages

    app.register_blueprint(api.bp)
    app.register_blueprint(pages.bp)
    return app
