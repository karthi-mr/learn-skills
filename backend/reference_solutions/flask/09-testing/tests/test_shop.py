import pytest


def test_list_products(client):
    r = client.get("/products")
    assert r.status_code == 200
    assert [(p["name"], p["price"], p["stock"]) for p in r.get_json()] == [
        ("Mug", 8.0, 5), ("Tee", 15.0, 2), ("Cap", 12.0, 0)]


def test_get_product_and_404(client):
    assert client.get("/products/2").get_json()["name"] == "Tee"
    r = client.get("/products/99")
    assert r.status_code == 404
    assert r.get_json() == {"error": "Product not found"}


def test_login(client):
    r = client.post("/login", json={"username": "  ada "})
    assert r.status_code == 200
    assert r.get_json() == {"user": "ada"}
    with client.session_transaction() as sess:
        assert sess["user"] == "ada"
    assert client.post("/login", json={"username": " "}).status_code == 400


def test_add_to_cart(client, add):
    r = add(1, 2)
    assert r.status_code == 201
    assert r.get_json() == {"items": [{"product_id": 1, "quantity": 2}]}
    cart = client.get("/cart").get_json()
    assert cart == {"items": [{"product_id": 1, "quantity": 2}], "subtotal": 16.0, "discount": 0, "total": 16.0}


@pytest.mark.parametrize("quantity", [0, -1, "2", 1.5, True])
def test_bad_quantity(add, quantity):
    assert add(1, quantity).status_code == 400


def test_unknown_product(add):
    assert add(42).status_code == 404


def test_stock_boundaries(add):
    assert add(2, 2).status_code == 201            # exactly the stock
    r = add(2, 1)                                   # one more, counting the cart
    assert r.status_code == 409
    assert r.get_json() == {"error": "Not enough stock", "available": 0}
    assert add(3).status_code == 409               # sold out


def test_checkout_requires_login(client, add):
    add(1)
    r = client.post("/checkout", json={})
    assert r.status_code == 401
    assert client.get("/cart").get_json()["items"] == [{"product_id": 1, "quantity": 1}]
    assert client.get("/products/1").get_json()["stock"] == 5


def test_checkout_empty_cart(logged_in):
    assert logged_in.post("/checkout", json={}).status_code == 400


def test_checkout_unknown_code(logged_in, add):
    add(1)
    assert logged_in.post("/checkout", json={"code": "FREE"}).status_code == 400


def test_checkout_with_discount(logged_in, add):
    add(1, 2)
    add(2, 1)
    r = logged_in.post("/checkout", json={"code": "SAVE10"})
    assert r.status_code == 201
    assert r.get_json() == {"id": 1, "user": "ada", "subtotal": 31.0, "discount": 3.1, "total": 27.9}


def test_half_discount(logged_in, add):
    add(2, 2)
    assert logged_in.post("/checkout", json={"code": "HALF"}).get_json()["total"] == 15.0


def test_checkout_side_effects(logged_in, add):
    add(1, 2)
    r = logged_in.post("/checkout", json={})
    assert r.status_code == 201
    assert r.get_json()["total"] == 16.0
    assert logged_in.get("/products/1").get_json()["stock"] == 3
    assert logged_in.get("/cart").get_json()["items"] == []
    assert logged_in.post("/checkout", json={}).status_code == 400
