"""A double-entry ledger."""

from collections import defaultdict


class InsufficientFunds(Exception):
    pass


class Ledger:
    def __init__(self) -> None:
        self._entries: list[tuple[str, int, str]] = []
        self._balances: dict[str, int] = defaultdict(int)
        self._keys: dict[str, tuple[str, str, int]] = {}

    def transfer(self, src: str, dst: str, amount: int, key: str) -> int:
        if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0:
            raise ValueError("amount must be a positive integer number of cents")
        if key in self._keys:
            if self._keys[key] != (src, dst, amount):
                raise ValueError("idempotency key reused with a different transfer")
            return 0
        if not src.startswith("external:") and self._balances[src] < amount:
            raise InsufficientFunds(f"{src} has {self._balances[src]}")
        self._entries += [(src, -amount, key), (dst, amount, key)]
        self._balances[src] -= amount
        self._balances[dst] += amount
        self._keys[key] = (src, dst, amount)
        return 2

    def balance(self, account: str) -> int:
        return self._balances.get(account, 0)

    def total(self) -> int:
        return sum(a for _, a, _ in self._entries)

    def entries(self) -> list[tuple[str, int, str]]:
        return list(self._entries)
