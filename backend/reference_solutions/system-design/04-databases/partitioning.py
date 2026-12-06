"""Partitioning: ranges, hashes, logical shards."""

import bisect
import zlib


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
