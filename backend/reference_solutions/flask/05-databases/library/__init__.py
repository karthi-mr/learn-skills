"""The application factory."""

from flask import Flask

from .extensions import db, migrate


def create_app(test_config=None):
    app = Flask(__name__)
    app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///library.db"
    if test_config:
        app.config.from_mapping(test_config)
    db.init_app(app)
    migrate.init_app(app, db)

    from . import api, models  # noqa: F401 - registers the models

    with app.app_context():
        db.create_all()
    app.register_blueprint(api.bp)
    return app
