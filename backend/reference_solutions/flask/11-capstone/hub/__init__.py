"""create_app(test_config=None): config, db, blueprints, error handlers."""

from flask import Flask

from .extensions import db


def create_app(test_config=None):
    app = Flask(__name__)
    app.json.sort_keys = False
    app.config.from_mapping(SECRET_KEY="dev", SQLALCHEMY_DATABASE_URI="sqlite:///hub.db")
    if test_config:
        app.config.update(test_config)
    db.init_app(app)

    from . import auth, bookmarks, models  # noqa: F401 - models registers the tables
    from .errors import register_error_handlers

    with app.app_context():
        db.create_all()
    app.register_blueprint(auth.bp)
    app.register_blueprint(bookmarks.bp)
    register_error_handlers(app)
    return app
