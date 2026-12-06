"""Re-pricing through a price source (a Protocol), and a generic helper."""

from __future__ import annotations
from collections.abc import Callable, Sequence
from typing import Protocol, TypeVar
from inventory import Inventory


T = TypeVar("T")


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
