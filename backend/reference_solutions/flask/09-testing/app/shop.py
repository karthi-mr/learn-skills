"""Shop routes and pricing — the code your tests must protect."""

from flask import Blueprint, abort, current_app, request, session

bp = Blueprint("shop", __name__)

DISCOUNTS = {"SAVE10": 10, "HALF": 50}


def products():
    return current_app.extensions["products"]


def price_cart(cart, code=None):
    """cart: {product_id(str): quantity} → {"subtotal", "discount", "total"}."""
    subtotal = sum(products()[int(pid)]["price"] * qty for pid, qty in cart.items())
    percent = DISCOUNTS[code] if code else 0
    discount = round(subtotal * percent / 100, 2)
    return {"subtotal": round(subtotal, 2), "discount": discount, "total": round(subtotal - discount, 2)}


@bp.errorhandler(404)
def not_found(e):
    return {"error": e.description}, 404


@bp.get("/products")
def list_products():
    return list(products().values())


@bp.get("/products/<int:pid>")
def show_product(pid):
    if pid not in products():
        abort(404, description="Product not found")
    return products()[pid]


@bp.post("/login")
def login():
    username = (request.get_json(silent=True) or {}).get("username", "")
    if not isinstance(username, str) or not username.strip():
        return {"error": "username is required"}, 400
    session["user"] = username.strip()
    return {"user": session["user"]}


@bp.get("/cart")
def show_cart():
    cart = session.get("cart", {})
    items = [{"product_id": int(pid), "quantity": qty} for pid, qty in cart.items()]
    return {"items": items, **price_cart(cart)}


@bp.post("/cart/items")
def add_to_cart():
    data = request.get_json(silent=True) or {}
    pid, quantity = data.get("product_id"), data.get("quantity", 1)
    if pid not in products():
        abort(404, description="Product not found")
    if not isinstance(quantity, int) or isinstance(quantity, bool) or quantity < 1:
        return {"error": "quantity must be a positive integer"}, 400
    cart = session.get("cart", {})
    in_cart = cart.get(str(pid), 0)
    if quantity + in_cart > products()[pid]["stock"]:
        return {"error": "Not enough stock", "available": products()[pid]["stock"] - in_cart}, 409
    cart[str(pid)] = in_cart + quantity
    session["cart"] = cart
    return {"items": [{"product_id": int(p), "quantity": q} for p, q in cart.items()]}, 201


@bp.post("/checkout")
def checkout():
    if "user" not in session:
        return {"error": "Login required"}, 401
    cart = session.get("cart", {})
    if not cart:
        return {"error": "Cart is empty"}, 400
    code = (request.get_json(silent=True) or {}).get("code")
    if code is not None and code not in DISCOUNTS:
        return {"error": "Unknown discount code"}, 400
    totals = price_cart(cart, code)
    for pid, qty in cart.items():
        products()[int(pid)]["stock"] -= qty
    orders = current_app.extensions["orders"]
    order = {"id": len(orders) + 1, "user": session["user"], **totals}
    orders.append(order)
    session.pop("cart", None)
    return order, 201
