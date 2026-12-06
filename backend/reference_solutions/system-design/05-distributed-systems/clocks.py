"""Logical clocks: Lamport, vector."""


class LamportClock:
    def __init__(self) -> None:
        self._t = 0

    @property
    def time(self) -> int:
        return self._t

    def tick(self) -> int:
        self._t += 1
        return self._t

    def receive(self, timestamp: int) -> int:
        self._t = max(self._t, timestamp) + 1
        return self._t


class VectorClock:
    def __init__(self, counters: dict[str, int] | None = None):
        self._c = {k: v for k, v in (counters or {}).items() if v}

    def increment(self, node: str) -> "VectorClock":
        c = dict(self._c)
        c[node] = c.get(node, 0) + 1
        return VectorClock(c)

    def merge(self, other: "VectorClock") -> "VectorClock":
        keys = set(self._c) | set(other._c)
        return VectorClock({k: max(self._c.get(k, 0), other._c.get(k, 0)) for k in keys})

    def compare(self, other: "VectorClock") -> str:
        keys = set(self._c) | set(other._c)
        le = all(self._c.get(k, 0) <= other._c.get(k, 0) for k in keys)
        ge = all(self._c.get(k, 0) >= other._c.get(k, 0) for k in keys)
        if le and ge:
            return "equal"
        if le:
            return "before"
        if ge:
            return "after"
        return "concurrent"

    def as_dict(self) -> dict[str, int]:
        return dict(self._c)
