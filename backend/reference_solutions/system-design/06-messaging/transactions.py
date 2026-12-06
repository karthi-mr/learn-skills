"""Exactly-once style transfers."""


class InsufficientFunds(Exception):
    pass


def _apply(balance: int, event: dict) -> int:
    if event["type"] == "deposited":
        return balance + event["amount"]
    if event["type"] == "withdrawn":
        return balance - event["amount"]
    return balance


class Account:
    def __init__(self, events: list[dict] | None = None):
        self._events = [dict(e) for e in (events or [])]
        self._balance = 0
        for e in self._events:
            self._balance = _apply(self._balance, e)

    def _append(self, event: dict) -> None:
        self._events.append(event)
        self._balance = _apply(self._balance, event)

    def deposit(self, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._append({"type": "deposited", "amount": amount})

    def withdraw(self, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        if amount > self._balance:
            raise InsufficientFunds(f"balance {self._balance} < {amount}")
        self._append({"type": "withdrawn", "amount": amount})

    @property
    def balance(self) -> int:
        return self._balance

    @property
    def events(self) -> list[dict]:
        return [dict(e) for e in self._events]

    def balance_at(self, version: int) -> int:
        balance = 0
        for e in self._events[:version]:
            balance = _apply(balance, e)
        return balance
