import pytest

from hub import create_app


@pytest.fixture
def client():
    app = create_app({"TESTING": True, "SECRET_KEY": "test", "SQLALCHEMY_DATABASE_URI": "sqlite://"})
    return app.test_client()


@pytest.fixture
def login(client):
    def _login(username="ada", password="correct-horse"):
        client.post("/api/auth/register", json={"username": username, "password": password})
        r = client.post("/api/auth/login", json={"username": username, "password": password})
        assert r.status_code == 200
        return client
    return _login
