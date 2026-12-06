"""Leader election votes and majorities."""


class RaftVoter:
    def __init__(self, current_term: int = 0, last_log_index: int = 0, last_log_term: int = 0):
        self._term = current_term
        self._voted_for: str | None = None
        self._last_index = last_log_index
        self._last_term = last_log_term

    @property
    def current_term(self) -> int:
        return self._term

    @property
    def voted_for(self) -> str | None:
        return self._voted_for

    def request_vote(self, term: int, candidate: str, last_log_index: int, last_log_term: int) -> tuple[int, bool]:
        if term < self._term:
            return self._term, False
        if term > self._term:
            self._term = term
            self._voted_for = None
        up_to_date = last_log_term > self._last_term or (
            last_log_term == self._last_term and last_log_index >= self._last_index)
        if self._voted_for in (None, candidate) and up_to_date:
            self._voted_for = candidate
            return self._term, True
        return self._term, False


def majority(n: int) -> int:
    if n < 1:
        raise ValueError("n must be >= 1")
    return n // 2 + 1
