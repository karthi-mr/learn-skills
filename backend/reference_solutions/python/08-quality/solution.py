"""Typed & Tested Inventory — reference solution."""
from __future__ import annotations

import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Protocol, TypeVar

logger = logging.getLogger("inventory")
LOW_STOCK = 5
T = TypeVar("T")


@dataclass
class Item:
    name: str
    price: float
    quantity: int


def parse_line(line: str) -> Item:
    parts = [p.strip() for p in line.split(",")]
    if len(parts) != 3:
        raise ValueError(f"expected 3 fields, got {len(parts)}")
    name, price_text, qty_text = parts
    if not name:
        raise ValueError("empty name")
    price, quantity = float(price_text), int(qty_text)
    if price < 0 or quantity < 0:
        raise ValueError("price and quantity must be non-negative")
    return Item(name, price, quantity)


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


def first(items: Sequence[T], default: T | None = None) -> T | None:
    return items[0] if items else default


class PriceSource(Protocol):
    def get_price(self, name: str) -> float | None: ...


def reprice(inventory: Inventory, source: PriceSource) -> int:
    changed = 0
    for item in inventory.items():
        new = source.get_price(item.name)
        if new is not None and new != item.price:
            item.price = new
            changed += 1
    return changed
