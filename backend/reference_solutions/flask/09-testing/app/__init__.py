"""The shop's application factory — DO NOT MODIFY (the grader plants bugs in app/shop.py)."""

import copy

from flask import Flask

SEED_PRODUCTS = {
    1: {"id": 1, "name": "Mug", "price": 8.0, "stock": 5},
    2: {"id": 2, "name": "Tee", "price": 15.0, "stock": 2},
    3: {"id": 3, "name": "Cap", "price": 12.0, "stock": 0},
}


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_mapping(SECRET_KEY="dev-only-secret")
    if test_config:
        app.config.update(test_config)
    app.extensions["products"] = copy.deepcopy(SEED_PRODUCTS)   # fresh data for every app
    app.extensions["orders"] = []

    from .shop import bp
    app.register_blueprint(bp)
    return app
