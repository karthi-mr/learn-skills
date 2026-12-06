"""Autoscaling decisions."""

import math


def desired_replicas(current: int, metric: float, target: float, minimum: int = 1, maximum: int = 100,
                     tolerance: float = 0.1) -> int:
    if target <= 0:
        raise ValueError("target must be > 0")
    if minimum > maximum:
        raise ValueError("minimum must be <= maximum")
    if current == 0:
        return minimum
    ratio = metric / target
    wanted = current if abs(ratio - 1) <= tolerance else math.ceil(current * ratio)
    return max(minimum, min(maximum, wanted))
