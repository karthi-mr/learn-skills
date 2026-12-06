"""Unique IDs: Snowflake."""

import time
from typing import Callable


TWITTER_EPOCH = 1288834974657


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
