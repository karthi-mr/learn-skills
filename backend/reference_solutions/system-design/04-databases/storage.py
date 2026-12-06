"""Storage Internals Lab — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   hashing.py             Stable hashing and a consistent-hash ring
#   replication.py         Replication with quorums
#   partitioning.py        Partitioning: ranges, hashes, logical shards

from hashing import stable_hash, ConsistentHashRing
from replication import quorum, ReplicatedStore
from partitioning import RangePartitioner, hash_partition, LogicalShardMap

__all__ = [
    "stable_hash",
    "ConsistentHashRing",
    "quorum",
    "ReplicatedStore",
    "RangePartitioner",
    "hash_partition",
    "LogicalShardMap",
]
