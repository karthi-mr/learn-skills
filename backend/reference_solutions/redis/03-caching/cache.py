"""Product catalogue cache — see the brief for the exact keys and rules."""
import json
import random
import time

import db
from conn import get_client

r = get_client()
TTL = 300            # seconds, plus 0–30 s of jitter
JITTER = 30
NEGATIVE_TTL = 30    # how long "not found" is remembered
NONE = "__none__"    # what a negative-cache entry holds


def _key(pid: int) -> str:
    return f"cache:product:{pid}"


def _decode(raw: str) -> dict | None:
    return None if raw == NONE else json.loads(raw)


def _store(target, pid: int, product: dict | None) -> None:
    if product is None:
        target.set(_key(pid), NONE, ex=NEGATIVE_TTL)
    else:
        target.set(_key(pid), json.dumps(product), ex=TTL + random.randint(0, JITTER))


def get_product(pid: int) -> dict | None:
    raw = r.get(_key(pid))
    if raw is not None:
        r.hincrby("cache:stats", "hits", 1)
        return _decode(raw)
    r.hincrby("cache:stats", "misses", 1)
    product = db.fetch_product(pid)
    _store(r, pid, product)
    return product


def update_product(pid: int, fields: dict) -> dict:
    product = db.fetch_product(pid)
    if product is None:
        raise KeyError(pid)
    merged = {**product, **fields}
    db.save_product(pid, merged)
    r.delete(_key(pid))
    return merged


def get_many(pids: list[int]) -> dict[int, dict]:
    if not pids:
        return {}
    result, misses = {}, []
    for pid, raw in zip(pids, r.mget([_key(p) for p in pids])):
        if raw is None:
            misses.append(pid)
        elif raw != NONE:
            result[pid] = json.loads(raw)
    hits = len(pids) - len(misses)
    if hits:
        r.hincrby("cache:stats", "hits", hits)
    if misses:
        r.hincrby("cache:stats", "misses", len(misses))
        found = db.fetch_many(misses)
        with r.pipeline(transaction=False) as pipe:
            for pid in misses:
                _store(pipe, pid, found.get(pid))
            pipe.execute()
        result.update(found)
    return {pid: result[pid] for pid in pids if pid in result}


def stats() -> dict:
    raw = r.hgetall("cache:stats")
    hits, misses = int(raw.get("hits", 0)), int(raw.get("misses", 0))
    total = hits + misses
    return {"hits": hits, "misses": misses, "hit_rate": round(hits / total, 2) if total else 0.0}


def get_product_locked(pid: int) -> dict | None:
    raw = r.get(_key(pid))
    if raw is not None:
        r.hincrby("cache:stats", "hits", 1)
        return _decode(raw)
    r.hincrby("cache:stats", "misses", 1)
    lock = f"lock:product:{pid}"
    if r.set(lock, "1", nx=True, px=5000):
        try:
            product = db.fetch_product(pid)
            _store(r, pid, product)
            return product
        finally:
            r.delete(lock)
    deadline = time.monotonic() + 1.0
    while time.monotonic() < deadline:
        time.sleep(0.05)
        raw = r.get(_key(pid))
        if raw is not None:
            r.hincrby("cache:stats", "hits", 1)
            return _decode(raw)
    return db.fetch_product(pid)
