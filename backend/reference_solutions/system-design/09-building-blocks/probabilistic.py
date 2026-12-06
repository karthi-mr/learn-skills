"""Probabilistic structures: Bloom filter, Count-Min sketch."""

import hashlib
import math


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
