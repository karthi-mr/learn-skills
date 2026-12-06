"""The inventory itself, with its logging."""

from __future__ import annotations
import logging
from collections.abc import Callable, Sequence
from models import Item


logger = logging.getLogger("inventory")


LOW_STOCK = 5


class Inventory:
    def __init__(self) -> None:
        self._items: dict[str, Item] = {}

    def __len__(self) -> int:
        return len(self._items)

    def add(self, item: Item) -> None:
        existing = self._items.get(item.name)
        if existing is None:
            self._items[item.name] = Item(item.name, item.price, item.quantity)
        else:
            existing.quantity += item.quantity
            existing.price = item.price

    def items(self) -> list[Item]:
        return list(self._items.values())

    def remove(self, name: str, qty: int) -> None:
        item = self._items[name]
        if qty <= 0 or qty > item.quantity:
            raise ValueError(f"cannot remove {qty} of {name}")
        item.quantity -= qty
        if item.quantity < LOW_STOCK:
            logger.warning("low stock for %s: %d left", name, item.quantity)

    def total_value(self) -> float:
        return round(sum(i.price * i.quantity for i in self._items.values()), 2)

    def low_stock(self, threshold: int = LOW_STOCK) -> list[str]:
        return sorted(i.name for i in self._items.values() if i.quantity < threshold)

    def find(self, predicate: Callable[[Item], bool]) -> list[Item]:
        return [i for i in self._items.values() if predicate(i)]
