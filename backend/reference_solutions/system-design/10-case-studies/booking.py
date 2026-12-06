"""Seat booking without double-selling."""


class SeatUnavailable(Exception):
    pass


class SeatBooking:
    def __init__(self, seats: list[str], hold_seconds: float = 300):
        self._hold_seconds = hold_seconds
        self._state: dict[str, tuple[str, str | None, float]] = {s: ("available", None, 0.0) for s in seats}

    def _current(self, seat: str, now: float) -> tuple[str, str | None, float]:
        status, user, until = self._state[seat]
        if status == "held" and now >= until:
            return "available", None, 0.0
        return status, user, until

    def hold(self, seat: str, user: str, now: float) -> None:
        status, holder, _ = self._current(seat, now)
        if status == "booked" or (status == "held" and holder != user):
            raise SeatUnavailable(seat)
        self._state[seat] = ("held", user, now + self._hold_seconds)

    def confirm(self, seat: str, user: str, now: float) -> None:
        status, holder, _ = self._current(seat, now)
        if status != "held" or holder != user:
            raise SeatUnavailable(seat)
        self._state[seat] = ("booked", user, 0.0)

    def release(self, seat: str, user: str) -> None:
        status, holder, _ = self._state[seat]
        if status == "held" and holder == user:
            self._state[seat] = ("available", None, 0.0)

    def available(self, now: float) -> list[str]:
        return sorted(s for s in self._state if self._current(s, now)[0] == "available")
