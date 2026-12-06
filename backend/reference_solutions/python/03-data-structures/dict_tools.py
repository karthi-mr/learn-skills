"""Dictionary helpers: inverting, merging inventories."""


def invert(mapping: dict) -> dict:
    out: dict = {}
    for key, value in mapping.items():
        out.setdefault(value, []).append(key)
    return {v: sorted(keys) for v, keys in out.items()}


def merge_inventories(a: dict[str, int], b: dict[str, int]) -> dict[str, int]:
    totals = dict(a)
    for item, qty in b.items():
        totals[item] = totals.get(item, 0) + qty
    return {k: v for k, v in totals.items() if v != 0}
