import pytest

from shipit import create_app


@pytest.fixture
def client():
    return create_app("testing").test_client()


def test_healthz_and_headers(client):
    r = client.get("/healthz")
    assert r.status_code == 200
    assert r.get_json() == {"status": "ok"}
    assert r.headers["X-Frame-Options"] == "DENY"


def test_production_needs_secret(monkeypatch):
    monkeypatch.delenv("FLASK_SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError):
        create_app("production")
    monkeypatch.setenv("FLASK_SECRET_KEY", "from-env")
    assert create_app("production").config["SECRET_KEY"] == "from-env"


def test_proxy_headers(client):
    r = client.get("/whoami", headers={"X-Forwarded-Proto": "https", "X-Forwarded-For": "203.0.113.9"})
    assert r.get_json() == {"scheme": "https", "remote_addr": "203.0.113.9"}
