"""A pretend slow product database — DO NOT MODIFY (the tests count its calls)."""
import copy
import time

from conn import get_client

_SEED = {
    1: {"id": 1, "name": "Mechanical keyboard", "price": 49.9, "stock": 12},
    2: {"id": 2, "name": "USB-C cable", "price": 7.5, "stock": 140},
    3: {"id": 3, "name": "27-inch monitor", "price": 219.0, "stock": 4},
    4: {"id": 4, "name": "Laptop stand", "price": 29.0, "stock": 0},
}
PRODUCTS: dict[int, dict] = {}
CALLS = {"fetch": 0, "fetch_many": 0, "save": 0}
LOCK_SEEN: list[int] = []         # PTTL of lock:product:{pid} while fetch_product ran (-2 = no lock)


def reset() -> None:
    PRODUCTS.clear()
    PRODUCTS.update(copy.deepcopy(_SEED))
    CALLS.update(fetch=0, fetch_many=0, save=0)
    LOCK_SEEN.clear()


def fetch_product(pid: int) -> dict | None:
    CALLS["fetch"] += 1
    LOCK_SEEN.append(get_client().pttl(f"lock:product:{pid}"))
    time.sleep(0.02)
    product = PRODUCTS.get(pid)
    return copy.deepcopy(product) if product else None


def fetch_many(pids: list[int]) -> dict[int, dict]:
    """One query for many products: {pid: product} for those that exist."""
    CALLS["fetch_many"] += 1
    time.sleep(0.02)
    return {pid: copy.deepcopy(PRODUCTS[pid]) for pid in pids if pid in PRODUCTS}


def save_product(pid: int, product: dict) -> None:
    CALLS["save"] += 1
    PRODUCTS[pid] = copy.deepcopy(product)


reset()
