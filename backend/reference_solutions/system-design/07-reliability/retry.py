"""Retries with back-off."""

import random
import time
from typing import Any, Callable


def retry(fn: Callable[[], Any], attempts: int = 3, base: float = 0.1, cap: float = 5.0,
          retry_on: tuple[type[BaseException], ...] = (Exception,),
          sleep: Callable[[float], None] = time.sleep, rng: random.Random | None = None) -> Any:
    if attempts < 1:
        raise ValueError("attempts must be >= 1")
    rng = rng or random
    for i in range(attempts):
        try:
            return fn()
        except retry_on:
            if i == attempts - 1:
                raise
            sleep(rng.uniform(0, min(cap, base * 2 ** i)))
