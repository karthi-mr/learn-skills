"""Concert ticket booking — see the brief for the exact keys and rules."""
from redis.exceptions import WatchError

from conn import get_client

r = get_client()
MAX_RETRIES = 50


def create_event(eid: str, name: str, seats: list[str], price_cents: int) -> bool:
    if r.exists(f"event:{eid}"):
        return False
    with r.pipeline() as pipe:
        pipe.hset(f"event:{eid}", mapping={"name": name, "price": price_cents, "sold": 0, "revenue": 0})
        pipe.sadd(f"event:{eid}:seats", *seats)
        pipe.execute()
    return True


def top_up(uid: str, cents: int) -> int:
    if cents <= 0:
        raise ValueError("top-up must be positive")
    return int(r.incrby(f"wallet:{uid}", cents))


def balance(uid: str) -> int:
    return int(r.get(f"wallet:{uid}") or 0)


def free_seats(eid: str) -> list[str]:
    return sorted(r.smembers(f"event:{eid}:seats"))


def book(eid: str, uid: str, seats: list[str]) -> str:
    if not seats or len(set(seats)) != len(seats):
        raise ValueError("seats must be a non-empty list without duplicates")
    event, seat_key, wallet = f"event:{eid}", f"event:{eid}:seats", f"wallet:{uid}"
    with r.pipeline() as pipe:
        for _ in range(MAX_RETRIES):
            try:
                pipe.watch(seat_key, wallet)
                price = pipe.hget(event, "price")
                if price is None:
                    raise KeyError(eid)
                for seat in seats:
                    if not pipe.sismember(seat_key, seat):
                        raise ValueError(f"seat taken: {seat}")
                total = int(price) * len(seats)
                if int(pipe.get(wallet) or 0) < total:
                    raise ValueError("insufficient funds")
                bid = f"b{r.incr('bookings:next_id')}"
                pipe.multi()
                pipe.srem(seat_key, *seats)
                pipe.decrby(wallet, total)
                pipe.hincrby(event, "sold", len(seats))
                pipe.hincrby(event, "revenue", total)
                pipe.hset(f"booking:{bid}", mapping={"event": eid, "user": uid, "seats": ",".join(seats), "total": total})
                pipe.rpush(f"user:{uid}:bookings", bid)
                pipe.execute()
                return bid
            except WatchError:
                continue
            except (KeyError, ValueError):
                pipe.reset()
                raise
    raise RuntimeError("too many conflicting bookings, please retry")


def cancel(bid: str) -> bool:
    key = f"booking:{bid}"
    with r.pipeline() as pipe:
        for _ in range(MAX_RETRIES):
            try:
                pipe.watch(key)
                data = pipe.hgetall(key)
                if not data:
                    pipe.reset()
                    return False
                seats, total, eid = data["seats"].split(","), int(data["total"]), data["event"]
                pipe.multi()
                pipe.sadd(f"event:{eid}:seats", *seats)
                pipe.incrby(f"wallet:{data['user']}", total)
                pipe.hincrby(f"event:{eid}", "sold", -len(seats))
                pipe.hincrby(f"event:{eid}", "revenue", -total)
                pipe.delete(key)
                pipe.lrem(f"user:{data['user']}:bookings", 0, bid)
                pipe.execute()
                return True
            except WatchError:
                continue
    raise RuntimeError("too many conflicts")


def sales_report(eids: list[str]) -> dict:
    with r.pipeline(transaction=False) as pipe:
        for eid in eids:
            pipe.hmget(f"event:{eid}", ["sold", "revenue"])
            pipe.scard(f"event:{eid}:seats")
        results = pipe.execute()
    report = {}
    for i, eid in enumerate(eids):
        (sold, revenue), free = results[2 * i], results[2 * i + 1]
        if sold is not None:
            report[eid] = {"sold": int(sold), "revenue": int(revenue), "free": free}
    return report
