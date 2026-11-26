"""Storage Internals Lab — reference solution."""
import bisect
import hashlib
import zlib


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


class RangePartitioner:
    def __init__(self, boundaries: list[str]):
        if any(a >= b for a, b in zip(boundaries, boundaries[1:])):
            raise ValueError("boundaries must be strictly increasing")
        self._boundaries = list(boundaries)

    def partition_for(self, key: str) -> int:
        return bisect.bisect_right(self._boundaries, key)

    @property
    def partitions(self) -> int:
        return len(self._boundaries) + 1


def hash_partition(key: str, partitions: int) -> int:
    if partitions < 1:
        raise ValueError("partitions must be >= 1")
    return zlib.crc32(key.encode()) % partitions


class LogicalShardMap:
    def __init__(self, logical: int, servers: list[str]):
        self._logical = logical
        self._placement = [servers[s % len(servers)] for s in range(logical)]

    def logical_shard(self, entity_id: int) -> int:
        return entity_id % self._logical

    def server_for(self, entity_id: int) -> str:
        return self._placement[self.logical_shard(entity_id)]

    def move(self, logical_shard: int, server: str) -> None:
        if not 0 <= logical_shard < self._logical:
            raise ValueError("no such logical shard")
        self._placement[logical_shard] = server

    def shards_on(self, server: str) -> list[int]:
        return [s for s, owner in enumerate(self._placement) if owner == server]
