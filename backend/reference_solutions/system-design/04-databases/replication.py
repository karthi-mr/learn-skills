"""Replication with quorums."""


def quorum(n: int, r: int, w: int) -> dict:
    if not (1 <= r <= n and 1 <= w <= n):
        raise ValueError("need 1 <= r, w <= n")
    return {
        "strong": r + w > n,
        "read_failures_tolerated": n - r,
        "write_failures_tolerated": n - w,
        "single_writer_majority": w > n / 2,
    }


class ReplicatedStore:
    def __init__(self, followers: list[str]):
        self._log: list[tuple[str, object]] = []
        self._leader: dict[str, object] = {}
        self._followers: dict[str, dict[str, object]] = {f: {} for f in followers}
        self._applied: dict[str, int] = {f: 0 for f in followers}

    def write(self, key: str, value) -> int:
        self._log.append((key, value))
        self._leader[key] = value
        return len(self._log)

    def replicate(self, follower: str, max_entries: int | None = None) -> int:
        if follower not in self._followers:
            raise KeyError(follower)
        start = self._applied[follower]
        end = len(self._log) if max_entries is None else min(len(self._log), start + max_entries)
        for key, value in self._log[start:end]:
            self._followers[follower][key] = value
        self._applied[follower] = end
        return end - start

    def lag(self, follower: str) -> int:
        return len(self._log) - self._applied[follower]

    def read(self, key: str, node: str = "leader", min_index: int = 0):
        if node == "leader":
            return self._leader.get(key)
        if node not in self._followers:
            raise KeyError(node)
        if self._applied[node] < min_index:
            return self._leader.get(key)
        return self._followers[node].get(key)
