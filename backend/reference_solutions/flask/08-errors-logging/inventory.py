"""Business logic — plain Python that raises the API's exceptions."""

from errors import NotFoundError, OutOfStockError, ValidationError

ITEMS = {
    "ABC-1": {"sku": "ABC-1", "name": "Widget", "stock": 10, "price": 2.5},
    "XYZ-9": {"sku": "XYZ-9", "name": "Gadget", "stock": 0, "price": 12.0},
    "LMN-3": {"sku": "LMN-3", "name": "Doohickey", "stock": 3, "price": 7.25},
}


def get_item(items, sku):
    try:
        return items[sku]
    except KeyError:
        raise NotFoundError(f"Item {sku} not found") from None


def reserve(items, sku, quantity):
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
        raise ValidationError({"quantity": "Quantity must be a positive integer"})
    item = get_item(items, sku)
    if quantity > item["stock"]:
        raise OutOfStockError(f"Only {item['stock']} left of {sku}", available=item["stock"])
    item["stock"] -= quantity
    return {"sku": sku, "reserved": quantity, "remaining": item["stock"]}
