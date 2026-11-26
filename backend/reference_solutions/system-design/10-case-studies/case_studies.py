"""Case Study Cores — reference solution."""
import math
import re
from collections import defaultdict

BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
_ALIAS = re.compile(r"[A-Za-z0-9_-]{3,30}")


def _base62(n: int) -> str:
    out = []
    while True:
        n, r = divmod(n, 62)
        out.append(BASE62[r])
        if n == 0:
            return "".join(reversed(out))


class UrlShortener:
    def __init__(self, start: int = 100_000):
        self._next = start
        self._links: dict[str, tuple[str, float | None]] = {}
        self._by_url: dict[str, str] = {}
        self._clicks: dict[str, int] = defaultdict(int)

    def _active(self, code: str, now: float) -> bool:
        link = self._links.get(code)
        return link is not None and (link[1] is None or now < link[1])

    def shorten(self, url: str, alias: str | None = None, ttl: float | None = None, now: float = 0) -> str:
        if not url.startswith(("http://", "https://")):
            raise ValueError("url must start with http:// or https://")
        expires = None if ttl is None else now + ttl
        if alias is not None:
            if not _ALIAS.fullmatch(alias):
                raise ValueError("alias must be 3-30 characters of letters, digits, _ or -")
            if alias in self._links:
                raise ValueError("alias already in use")
            self._links[alias] = (url, expires)
            return alias
        existing = self._by_url.get(url)
        if existing and self._active(existing, now):
            return existing
        code = _base62(self._next)
        self._next += 1
        self._links[code] = (url, expires)
        self._by_url[url] = code
        return code

    def resolve(self, code: str, now: float = 0) -> str | None:
        if not self._active(code, now):
            return None
        self._clicks[code] += 1
        return self._links[code][0]

    def clicks(self, code: str) -> int:
        return self._clicks.get(code, 0)


class NewsFeed:
    def __init__(self, celebrity_threshold: int = 1000):
        self._threshold = celebrity_threshold
        self._followers: dict[str, set[str]] = defaultdict(set)
        self._following: dict[str, set[str]] = defaultdict(set)
        self._posts: dict[str, list[tuple[float, str]]] = defaultdict(list)
        self._timelines: dict[str, list[tuple[float, str]]] = defaultdict(list)
        self._writes = 0

    def _is_celebrity(self, author: str) -> bool:
        return len(self._followers[author]) > self._threshold

    def follow(self, follower: str, author: str) -> None:
        self._followers[author].add(follower)
        self._following[follower].add(author)

    def post(self, author: str, post_id: str, ts: float) -> None:
        self._posts[author].append((ts, post_id))
        if not self._is_celebrity(author):
            for f in self._followers[author]:
                self._timelines[f].append((ts, post_id))
                self._writes += 1

    def feed(self, user: str, limit: int = 20) -> list[str]:
        items = set(self._timelines[user])
        for author in self._following[user]:
            if self._is_celebrity(author):
                items.update(self._posts[author])
        ordered = sorted(items, key=lambda p: (p[0], p[1]), reverse=True)
        return [pid for _, pid in ordered[:limit]]

    @property
    def fanout_writes(self) -> int:
        return self._writes


class SeatUnavailable(Exception):
    pass


class SeatBooking:
    def __init__(self, seats: list[str], hold_seconds: float = 300):
        self._hold_seconds = hold_seconds
        self._state: dict[str, tuple[str, str | None, float]] = {s: ("available", None, 0.0) for s in seats}

    def _current(self, seat: str, now: float) -> tuple[str, str | None, float]:
        status, user, until = self._state[seat]
        if status == "held" and now >= until:
            return "available", None, 0.0
        return status, user, until

    def hold(self, seat: str, user: str, now: float) -> None:
        status, holder, _ = self._current(seat, now)
        if status == "booked" or (status == "held" and holder != user):
            raise SeatUnavailable(seat)
        self._state[seat] = ("held", user, now + self._hold_seconds)

    def confirm(self, seat: str, user: str, now: float) -> None:
        status, holder, _ = self._current(seat, now)
        if status != "held" or holder != user:
            raise SeatUnavailable(seat)
        self._state[seat] = ("booked", user, 0.0)

    def release(self, seat: str, user: str) -> None:
        status, holder, _ = self._state[seat]
        if status == "held" and holder == user:
            self._state[seat] = ("available", None, 0.0)

    def available(self, now: float) -> list[str]:
        return sorted(s for s in self._state if self._current(s, now)[0] == "available")


class ChatService:
    def __init__(self) -> None:
        self._messages: dict[str, list[tuple[int, str, str]]] = defaultdict(list)
        self._client_ids: dict[tuple[str, str], int] = {}
        self._read: dict[tuple[str, str], int] = defaultdict(int)

    def send(self, conv: str, sender: str, text: str, client_id: str) -> int:
        if (conv, client_id) in self._client_ids:
            return self._client_ids[(conv, client_id)]
        seq = len(self._messages[conv]) + 1
        self._messages[conv].append((seq, sender, text))
        self._client_ids[(conv, client_id)] = seq
        return seq

    def history(self, conv: str, after_seq: int = 0, limit: int = 50) -> list[tuple[int, str, str]]:
        return [m for m in self._messages.get(conv, []) if m[0] > after_seq][:limit]

    def mark_read(self, conv: str, user: str, seq: int) -> None:
        self._read[(conv, user)] = max(self._read[(conv, user)], seq)

    def unread(self, conv: str, user: str) -> int:
        pos = self._read.get((conv, user), 0)
        return sum(1 for seq, sender, _ in self._messages.get(conv, []) if seq > pos and sender != user)


class InsufficientFunds(Exception):
    pass


class Ledger:
    def __init__(self) -> None:
        self._entries: list[tuple[str, int, str]] = []
        self._balances: dict[str, int] = defaultdict(int)
        self._keys: dict[str, tuple[str, str, int]] = {}

    def transfer(self, src: str, dst: str, amount: int, key: str) -> int:
        if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0:
            raise ValueError("amount must be a positive integer number of cents")
        if key in self._keys:
            if self._keys[key] != (src, dst, amount):
                raise ValueError("idempotency key reused with a different transfer")
            return 0
        if not src.startswith("external:") and self._balances[src] < amount:
            raise InsufficientFunds(f"{src} has {self._balances[src]}")
        self._entries += [(src, -amount, key), (dst, amount, key)]
        self._balances[src] -= amount
        self._balances[dst] += amount
        self._keys[key] = (src, dst, amount)
        return 2

    def balance(self, account: str) -> int:
        return self._balances.get(account, 0)

    def total(self) -> int:
        return sum(a for _, a, _ in self._entries)

    def entries(self) -> list[tuple[str, int, str]]:
        return list(self._entries)


def _km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def match_driver(rider: tuple[float, float], drivers: dict[str, dict], max_km: float = 5.0) -> str | None:
    candidates = sorted((_km(rider, d["loc"]), name) for name, d in drivers.items() if d["available"])
    return next((name for dist, name in candidates if dist <= max_km), None)
