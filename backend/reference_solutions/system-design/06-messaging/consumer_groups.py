"""Consumer groups and partition assignment."""

from typing import Any, Callable
from partitioned_log import PartitionedLog


def range_assign(members: list[str], partitions: int) -> dict[str, list[int]]:
    ordered = sorted(members)
    per, extra = divmod(partitions, len(ordered))
    out, start = {}, 0
    for i, m in enumerate(ordered):
        take = per + (1 if i < extra else 0)
        out[m] = list(range(start, start + take))
        start += take
    return out


class ConsumerGroup:
    def __init__(self, log: PartitionedLog, members: list[str]):
        self._log = log
        self._committed = [0] * log.partitions
        self.set_members(members)

    def set_members(self, members: list[str]) -> None:
        self._assignment = range_assign(members, self._log.partitions)

    def assignment(self, member: str) -> list[int]:
        return list(self._assignment.get(member, []))

    def poll(self, member: str, max_per_partition: int = 100) -> list[tuple[int, int, Any]]:
        out = []
        for p in self.assignment(member):
            for offset, value in self._log.read(p, self._committed[p], max_per_partition):
                out.append((p, offset, value))
        return out

    def commit(self, partition: int, next_offset: int) -> None:
        self._committed[partition] = max(self._committed[partition], next_offset)

    def lag(self) -> int:
        return sum(self._log.end_offset(p) - c for p, c in enumerate(self._committed))
