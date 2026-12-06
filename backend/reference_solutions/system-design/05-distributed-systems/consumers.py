"""Idempotent consumers."""

from collections import OrderedDict
from typing import Any, Callable


class IdempotentConsumer:
    def __init__(self, window: int = 10_000):
        self._window = window
        self._seen: OrderedDict[str, None] = OrderedDict()

    def process(self, message_id: str, handler: Callable[[], Any]) -> bool:
        if message_id in self._seen:
            return False
        handler()
        self._seen[message_id] = None
        while len(self._seen) > self._window:
            self._seen.popitem(last=False)
        return True
