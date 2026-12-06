"""Fencing tokens."""

from typing import Any, Callable


class StaleTokenError(Exception):
    pass


class FencedStorage:
    def __init__(self) -> None:
        self._highest = None
        self._data: dict[str, Any] = {}

    def write(self, token: int, key: str, value: Any) -> None:
        if self._highest is not None and token < self._highest:
            raise StaleTokenError(f"token {token} < {self._highest}")
        self._highest = token
        self._data[key] = value

    def read(self, key: str) -> Any:
        return self._data.get(key)
