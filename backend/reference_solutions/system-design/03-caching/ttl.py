"""Jittered TTLs."""

import random


def jittered_ttl(base: float, jitter: float = 0.1, rng: random.Random | None = None) -> float:
    if base <= 0 or not 0 <= jitter < 1:
        raise ValueError("need base > 0 and 0 <= jitter < 1")
    return (rng or random).uniform(base * (1 - jitter), base * (1 + jitter))
