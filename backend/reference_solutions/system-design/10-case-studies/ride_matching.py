"""Matching a rider to a driver."""

import math


def _km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def match_driver(rider: tuple[float, float], drivers: dict[str, dict], max_km: float = 5.0) -> str | None:
    candidates = sorted((_km(rider, d["loc"]), name) for name, d in drivers.items() if d["available"])
    return next((name for dist, name in candidates if dist <= max_km), None)
