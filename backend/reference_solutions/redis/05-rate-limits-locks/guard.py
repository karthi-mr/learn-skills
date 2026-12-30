"""API guard: rate limiters and a distributed lock — see the brief for the exact keys and rules.

Every limiter takes `now` (seconds, a float) instead of reading the clock, so it can be tested.
"""
import math
import time
import uuid

from redis.exceptions import WatchError

from conn import get_client

r = get_client()


def fixed_window(user: str, limit: int, window: int, now: float) -> tuple[bool, int]:
    key = f"rl:fw:{user}:{int(now // window)}"
    count = r.incr(key)
    if count == 1:
        r.expire(key, window)
    return count <= limit, max(0, limit - count)


def sliding_log(user: str, limit: int, window: int, now: float) -> tuple[bool, int]:
    key = f"rl:sl:{user}"
    with r.pipeline() as pipe:
        while True:
            try:
                pipe.watch(key)
                count = pipe.zcount(key, f"({now - window}", "+inf")
                if count >= limit:
                    pipe.unwatch()
                    return False, 0
                pipe.multi()
                pipe.zremrangebyscore(key, "-inf", now - window)
                pipe.zadd(key, {f"{now}-{uuid.uuid4().hex}": now})
                pipe.expire(key, window)
                pipe.execute()
                return True, limit - count - 1
            except WatchError:
                continue


def token_bucket(user: str, capacity: int, rate: float, now: float, cost: int = 1) -> tuple[bool, int]:
    key = f"rl:tb:{user}"
    with r.pipeline() as pipe:
        while True:
            try:
                pipe.watch(key)
                state = pipe.hgetall(key)
                tokens = float(state["tokens"]) if state else float(capacity)
                last = float(state["ts"]) if state else now
                tokens = min(capacity, tokens + (now - last) * rate)
                allowed = tokens >= cost
                if allowed:
                    tokens -= cost
                pipe.multi()
                pipe.hset(key, mapping={"tokens": tokens, "ts": now})
                pipe.expire(key, math.ceil(capacity / rate))
                pipe.execute()
                return allowed, math.floor(tokens)
            except WatchError:
                continue


def acquire_lock(name: str, ttl_ms: int) -> str | None:
    token = uuid.uuid4().hex
    return token if r.set(f"lock:{name}", token, nx=True, px=ttl_ms) else None


def _if_owner(name: str, token: str, action) -> bool:
    key = f"lock:{name}"
    with r.pipeline() as pipe:
        try:
            pipe.watch(key)
            if pipe.get(key) != token:
                pipe.unwatch()
                return False
            pipe.multi()
            action(pipe, key)
            pipe.execute()
            return True
        except WatchError:
            return False


def release_lock(name: str, token: str) -> bool:
    return _if_owner(name, token, lambda pipe, key: pipe.delete(key))


def extend_lock(name: str, token: str, ttl_ms: int) -> bool:
    return _if_owner(name, token, lambda pipe, key: pipe.pexpire(key, ttl_ms))


def run_exclusive(name: str, fn, ttl_ms: int = 5000, wait_s: float = 1.0):
    deadline = time.monotonic() + wait_s
    token = acquire_lock(name, ttl_ms)
    while token is None:
        if time.monotonic() >= deadline:
            raise TimeoutError(f"lock {name!r} is busy")
        time.sleep(0.05)
        token = acquire_lock(name, ttl_ms)
    try:
        return fn()
    finally:
        release_lock(name, token)
