from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    assert client.get("/health").json() == {"status": "ok"}


def test_hello_sets_request_id():
    r = client.get("/hello/ann", headers={"X-Request-ID": "abc"})
    assert r.json() == {"message": "Hello, ann!"}
    assert r.headers["x-request-id"] == "abc"


def test_metrics_counts_requests():
    client.get("/hello/bob")
    assert "http_requests_total" in client.get("/metrics").text
