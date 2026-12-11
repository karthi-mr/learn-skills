import pytest

from app import create_app


@pytest.fixture
def app():
    return create_app({"TESTING": True, "SECRET_KEY": "test"})


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def add(client):
    def _add(product_id, quantity=1):
        return client.post("/cart/items", json={"product_id": product_id, "quantity": quantity})
    return _add


@pytest.fixture
def logged_in(client):
    r = client.post("/login", json={"username": "ada"})
    assert r.status_code == 200
    return client
