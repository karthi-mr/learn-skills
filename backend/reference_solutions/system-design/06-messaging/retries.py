"""Back-off and retries."""

from typing import Any, Callable


def backoff_delays(base: float, factor: float, max_delay: float, attempts: int) -> list[float]:
    return [min(max_delay, base * factor ** i) for i in range(attempts)]


def process_with_retries(messages: list[Any], handler: Callable[[Any], Any], max_attempts: int = 3
                         ) -> tuple[list[Any], list[tuple[Any, str]]]:
    ok, dead = [], []
    for m in messages:
        last_error = None
        for _ in range(max_attempts):
            try:
                handler(m)
                ok.append(m)
                break
            except Exception as exc:
                last_error = exc
        else:
            dead.append((m, str(last_error)))
    return ok, dead
