"""Parsing a line of the inventory file."""

from __future__ import annotations
from models import Item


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
