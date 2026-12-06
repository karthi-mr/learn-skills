"""Stable hashing and a consistent-hash ring."""

import bisect
import hashlib


def stable_hash(text: str) -> int:
    return int(hashlib.md5(text.encode()).hexdigest(), 16)


class ConsistentHashRing:
    def __init__(self, nodes: list[str] | None = None, vnodes: int = 100):
        self._vnodes = vnodes
        self._points: list[int] = []
        self._owners: list[str] = []
        self._nodes: set[str] = set()
        for node in nodes or []:
            self.add_node(node)

    def add_node(self, node: str) -> None:
        if node in self._nodes:
            raise ValueError(f"{node!r} already in ring")
        self._nodes.add(node)
        for i in range(self._vnodes):
            point = stable_hash(f"{node}#{i}")
            idx = bisect.bisect_left(self._points, point)
            self._points.insert(idx, point)
            self._owners.insert(idx, node)

    def remove_node(self, node: str) -> None:
        if node not in self._nodes:
            raise KeyError(node)
        self._nodes.remove(node)
        keep = [(p, o) for p, o in zip(self._points, self._owners) if o != node]
        self._points = [p for p, _ in keep]
        self._owners = [o for _, o in keep]

    def _start(self, key: str) -> int:
        if not self._points:
            raise LookupError("ring is empty")
        return bisect.bisect_right(self._points, stable_hash(key)) % len(self._points)

    def get_node(self, key: str) -> str:
        return self._owners[self._start(key)]

    def get_nodes(self, key: str, count: int) -> list[str]:
        start = self._start(key)
        wanted = min(count, len(self._nodes))
        result: list[str] = []
        for step in range(len(self._owners)):
            owner = self._owners[(start + step) % len(self._owners)]
            if owner not in result:
                result.append(owner)
                if len(result) == wanted:
                    break
        return result

    @property
    def nodes(self) -> list[str]:
        return sorted(self._nodes)
