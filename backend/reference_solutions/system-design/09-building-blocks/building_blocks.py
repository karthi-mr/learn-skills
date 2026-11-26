"""Building Blocks Lab — reference solution."""
import hashlib
import math
import re
import time
from collections import Counter, defaultdict
from typing import Callable

TWITTER_EPOCH = 1288834974657
BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
GEOHASH32 = "0123456789bcdefghjkmnpqrstuvwxyz"
_B62_INDEX = {c: i for i, c in enumerate(BASE62)}


class ClockMovedBackwards(Exception):
    pass


class Snowflake:
    def __init__(self, machine_id: int, clock_ms: Callable[[], int] = lambda: time.time_ns() // 1_000_000,
                 epoch: int = TWITTER_EPOCH):
        if not 0 <= machine_id < 1024:
            raise ValueError("machine_id must be in [0, 1024)")
        self._machine, self._clock, self._epoch = machine_id, clock_ms, epoch
        self._last_ms = -1
        self._seq = 0

    def next_id(self) -> int:
        now = self._clock()
        if now < self._last_ms:
            raise ClockMovedBackwards(f"clock went from {self._last_ms} to {now}")
        if now == self._last_ms:
            self._seq += 1
            if self._seq > 4095:
                while now <= self._last_ms:
                    now = self._clock()
                    if now < self._last_ms:
                        raise ClockMovedBackwards(f"clock went from {self._last_ms} to {now}")
                self._seq = 0
        else:
            self._seq = 0
        self._last_ms = now
        return ((now - self._epoch) << 22) | (self._machine << 12) | self._seq


def parse_snowflake(snowflake_id: int, epoch: int = TWITTER_EPOCH) -> tuple[int, int, int]:
    return (snowflake_id >> 22) + epoch, (snowflake_id >> 12) & 0x3FF, snowflake_id & 0xFFF


def base62_encode(n: int) -> str:
    if n < 0:
        raise ValueError("negative")
    chars = []
    while True:
        n, r = divmod(n, 62)
        chars.append(BASE62[r])
        if n == 0:
            return "".join(reversed(chars))


def base62_decode(s: str) -> int:
    if not s:
        raise ValueError("empty")
    n = 0
    for ch in s:
        if ch not in _B62_INDEX:
            raise ValueError(f"invalid character {ch!r}")
        n = n * 62 + _B62_INDEX[ch]
    return n


def bloom_parameters(n: int, false_positive_rate: float) -> tuple[int, int]:
    m = math.ceil(-n * math.log(false_positive_rate) / math.log(2) ** 2)
    k = max(1, round(m / n * math.log(2)))
    return m, k


class BloomFilter:
    def __init__(self, m: int, k: int):
        self._m, self._k = m, k
        self._bits = bytearray(m)

    def _positions(self, item: str) -> list[int]:
        d = hashlib.sha256(item.encode()).digest()
        h1 = int.from_bytes(d[:8], "big")
        h2 = int.from_bytes(d[8:16], "big") | 1
        return [(h1 + i * h2) % self._m for i in range(self._k)]

    def add(self, item: str) -> None:
        for p in self._positions(item):
            self._bits[p] = 1

    def __contains__(self, item: str) -> bool:
        return all(self._bits[p] for p in self._positions(item))

    @property
    def bits_set(self) -> int:
        return sum(self._bits)


class CountMinSketch:
    def __init__(self, width: int, depth: int):
        self._w, self._d = width, depth
        self._rows = [[0] * width for _ in range(depth)]

    def _col(self, row: int, item: str) -> int:
        return int(hashlib.sha256(f"{row}:{item}".encode()).hexdigest(), 16) % self._w

    def add(self, item: str, count: int = 1) -> None:
        for i in range(self._d):
            self._rows[i][self._col(i, item)] += count

    def estimate(self, item: str) -> int:
        return min(self._rows[i][self._col(i, item)] for i in range(self._d))


def _terms(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


class InvertedIndex:
    def __init__(self) -> None:
        self._postings: dict[str, dict[int, int]] = defaultdict(dict)
        self._docs: dict[int, Counter] = {}

    def add(self, doc_id: int, text: str) -> None:
        self.remove(doc_id)
        counts = Counter(_terms(text))
        self._docs[doc_id] = counts
        for term, tf in counts.items():
            self._postings[term][doc_id] = tf

    def remove(self, doc_id: int) -> None:
        for term in self._docs.pop(doc_id, Counter()):
            self._postings[term].pop(doc_id, None)
            if not self._postings[term]:
                del self._postings[term]

    def search(self, query: str) -> list[int]:
        terms = _terms(query)
        if not terms:
            return []
        docs = set(self._postings.get(terms[0], {}))
        for t in terms[1:]:
            docs &= set(self._postings.get(t, {}))
        score = lambda d: sum(self._postings[t][d] for t in terms)
        return sorted(docs, key=lambda d: (-score(d), d))


def geohash_encode(lat: float, lon: float, precision: int = 9) -> str:
    lat_range, lon_range = [-90.0, 90.0], [-180.0, 180.0]
    out, bits, bit_count, even = [], 0, 0, True
    while len(out) < precision:
        rng, value = (lon_range, lon) if even else (lat_range, lat)
        mid = (rng[0] + rng[1]) / 2
        if value >= mid:
            bits = bits * 2 + 1
            rng[0] = mid
        else:
            bits = bits * 2
            rng[1] = mid
        even = not even
        bit_count += 1
        if bit_count == 5:
            out.append(GEOHASH32[bits])
            bits, bit_count = 0, 0
    return "".join(out)


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def nearby(origin: tuple[float, float], places: dict[str, tuple[float, float]], radius_km: float) -> list[str]:
    hits = [(haversine_km(origin, p), name) for name, p in places.items()]
    return [name for d, name in sorted(hits) if d <= radius_km]
