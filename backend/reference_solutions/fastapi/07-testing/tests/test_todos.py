import pytest

from tests.conftest import AUTH


def test_create_returns_201_and_body(client):
    r = client.post("/todos", json={"title": "Write tests"}, headers=AUTH)
    assert r.status_code == 201
    assert r.json()["title"] == "Write tests"
    assert r.json()["done"] is False


def test_create_requires_token(client):
    assert client.post("/todos", json={"title": "x"}).status_code == 401
    assert client.post("/todos", json={"title": "x"}, headers={"X-Token": "nope"}).status_code == 401


@pytest.mark.parametrize("body", [{}, {"title": ""}, {"title": "x" * 101}])
def test_create_validation(client, body):
    assert client.post("/todos", json=body, headers=AUTH).status_code == 422


def test_get_todo(client, make_todo):
    todo = make_todo("Fetch me")
    r = client.get(f"/todos/{todo['id']}")
    assert r.status_code == 200
    assert r.json()["title"] == "Fetch me"


def test_get_unknown_is_404(client):
    assert client.get("/todos/9999").status_code == 404


def test_list_and_filter(client, make_todo):
    a = make_todo("a")
    make_todo("b")
    client.patch(f"/todos/{a['id']}", json={"done": True}, headers=AUTH)
    assert [t["title"] for t in client.get("/todos").json()] == ["a", "b"]
    assert [t["title"] for t in client.get("/todos", params={"done": True}).json()] == ["a"]


def test_patch_partial_update(client, make_todo):
    todo = make_todo("Keep title")
    r = client.patch(f"/todos/{todo['id']}", json={"done": True}, headers=AUTH)
    assert r.status_code == 200
    assert r.json() == {"id": todo["id"], "title": "Keep title", "done": True}


def test_patch_requires_token(client, make_todo):
    todo = make_todo()
    assert client.patch(f"/todos/{todo['id']}", json={"done": True}).status_code == 401


def test_delete_removes_todo(client, make_todo):
    todo = make_todo()
    assert client.delete(f"/todos/{todo['id']}", headers=AUTH).status_code == 204
    assert client.get(f"/todos/{todo['id']}").status_code == 404


def test_delete_requires_token(client, make_todo):
    todo = make_todo()
    assert client.delete(f"/todos/{todo['id']}").status_code == 401
