def test_register_and_duplicate(client):
    r = client.post("/api/auth/register", json={"username": "ada", "password": "correct-horse"})
    assert r.status_code == 201
    assert r.get_json()["username"] == "ada"
    assert client.post("/api/auth/register", json={"username": "ada", "password": "x" * 10}).status_code == 409


def test_bookmarks_need_login(client):
    assert client.get("/api/bookmarks").status_code == 401


def test_create_normalises_tags(login):
    c = login()
    r = c.post("/api/bookmarks", json={"url": "https://a.example", "title": " A ", "tags": ["X", "x ", "y"]})
    assert r.status_code == 201
    assert r.get_json()["tags"] == ["x", "y"]
    assert r.get_json()["title"] == "A"


def test_validation(login):
    r = login().post("/api/bookmarks", json={"url": "nope", "title": ""})
    assert r.status_code == 422
    assert set(r.get_json()["details"]) == {"url", "title"}


def test_ownership(client, login):
    login("ada").post("/api/bookmarks", json={"url": "https://a.example", "title": "A"})
    client.post("/api/auth/logout")
    other = login("mallory", "sneaky-pass")
    assert other.get("/api/bookmarks/1").status_code == 404
    assert other.get("/api/bookmarks").get_json()["total"] == 0


def test_pagination(login):
    c = login()
    for i in range(3):
        c.post("/api/bookmarks", json={"url": f"https://{i}.example", "title": f"T{i}"})
    body = c.get("/api/bookmarks?per_page=2&page=2").get_json()
    assert body["total"] == 3
    assert [b["title"] for b in body["items"]] == ["T2"]
