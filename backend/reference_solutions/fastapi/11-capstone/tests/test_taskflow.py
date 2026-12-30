import pytest


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_register_is_member(client):
    r = client.post("/auth/register", json={"username": "ann", "email": "ann@example.com", "password": "password-123", "role": "admin"})
    assert r.status_code == 201
    assert r.json()["role"] == "member"


def test_projects_are_private(client, login):
    alice, bob = login("alice"), login("bob")
    pid = client.post("/projects", json={"name": "Secret"}, headers=alice).json()["id"]
    assert client.get(f"/projects/{pid}", headers=bob).status_code == 404
    assert client.get("/projects", headers=bob).json()["total"] == 0


def test_task_filters(client, login):
    h = login("carol")
    pid = client.post("/projects", json={"name": "P"}, headers=h).json()["id"]
    for p in ["high", "low", "low"]:
        client.post(f"/projects/{pid}/tasks", json={"title": p, "priority": p}, headers=h)
    assert client.get(f"/projects/{pid}/tasks", params={"priority": "low"}, headers=h).json()["total"] == 2


def test_validation_envelope(client, login):
    h = login("dave")
    pid = client.post("/projects", json={"name": "P"}, headers=h).json()["id"]
    r = client.post(f"/projects/{pid}/tasks", json={"title": "x", "priority": "urgent"}, headers=h)
    assert r.status_code == 422
    assert r.json()["error"] == "validation_error"


@pytest.mark.parametrize("password, status", [("a" * 72, 201), ("a" * 73, 422), ("é" * 36, 201), ("é" * 36 + "a", 422)])
def test_password_limit_is_72_bytes(client, password, status):
    r = client.post("/auth/register", json={"username": "erin", "email": "erin@example.com", "password": password})
    assert r.status_code == status
    r = client.post("/auth/token", data={"username": "erin", "password": password})
    assert r.status_code == (200 if status == 201 else 401)
