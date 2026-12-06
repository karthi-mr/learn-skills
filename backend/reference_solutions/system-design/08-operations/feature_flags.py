"""Feature flags and gradual roll-outs."""

import zlib


def rollout_bucket(user_id: str, feature: str) -> int:
    return zlib.crc32(f"{feature}:{user_id}".encode()) % 100


def is_enabled(user_id: str, feature: str, percent: float, allow: set[str] | None = None,
               deny: set[str] | None = None) -> bool:
    if deny and user_id in deny:
        return False
    if allow and user_id in allow:
        return True
    return rollout_bucket(user_id, feature) < percent
