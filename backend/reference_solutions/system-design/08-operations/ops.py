"""Operations Toolkit — reference solution."""
import math
import re
import zlib


def percentile(values: list[float], p: float) -> float:
    if not values:
        raise ValueError("no values")
    if not 0 < p <= 100:
        raise ValueError("p must be in (0, 100]")
    ordered = sorted(values)
    rank = max(1, math.ceil(p / 100 * len(ordered)))
    return ordered[rank - 1]


def summarize(values: list[float]) -> dict:
    if not values:
        raise ValueError("no values")
    return {
        "count": len(values),
        "mean": sum(values) / len(values),
        "p50": percentile(values, 50),
        "p95": percentile(values, 95),
        "p99": percentile(values, 99),
        "max": max(values),
    }


def burn_rate(error_ratio: float, slo_percent: float) -> float:
    if not 0 < slo_percent < 100:
        raise ValueError("slo_percent must be between 0 and 100 (exclusive)")
    return error_ratio / (1 - slo_percent / 100)


def should_page(long_window_error_ratio: float, short_window_error_ratio: float, slo_percent: float,
                threshold: float = 14.4) -> bool:
    return (burn_rate(long_window_error_ratio, slo_percent) >= threshold
            and burn_rate(short_window_error_ratio, slo_percent) >= threshold)


def error_budget_remaining(slo_percent: float, total_requests: int, failed_requests: int) -> float:
    if total_requests == 0:
        return 1.0
    return 1 - failed_requests / (total_requests * (1 - slo_percent / 100))


def rollout_bucket(user_id: str, feature: str) -> int:
    return zlib.crc32(f"{feature}:{user_id}".encode()) % 100


def is_enabled(user_id: str, feature: str, percent: float, allow: set[str] | None = None,
               deny: set[str] | None = None) -> bool:
    if deny and user_id in deny:
        return False
    if allow and user_id in allow:
        return True
    return rollout_bucket(user_id, feature) < percent


def canary_verdict(baseline_errors: int, baseline_total: int, canary_errors: int, canary_total: int,
                   max_ratio: float = 1.5, min_requests: int = 100, min_error_rate: float = 0.001) -> str:
    if canary_total < min_requests or baseline_total == 0:
        return "wait"
    baseline_rate = baseline_errors / baseline_total
    canary_rate = canary_errors / canary_total
    if canary_rate > max(baseline_rate * max_ratio, min_error_rate):
        return "rollback"
    return "promote"


_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_CARD = re.compile(r"(?<![\d])(?:\d[ -]?){12,15}\d(?![\d])")
_BEARER = re.compile(r"(Bearer\s+)[\w.~+/=-]+")
_PASSWORD = re.compile(r"(password=)[^\s&,]*", re.IGNORECASE)


def _mask_card(m: re.Match) -> str:
    digits = re.sub(r"\D", "", m.group(0))
    return f"[card ****{digits[-4:]}]"


def redact(line: str) -> str:
    line = _EMAIL.sub("[email]", line)
    line = _BEARER.sub(r"\1[token]", line)
    line = _PASSWORD.sub(r"\1[redacted]", line)
    return _CARD.sub(_mask_card, line)


class Rbac:
    def __init__(self, roles: dict[str, set[str]]):
        self._roles = {name: set(perms) for name, perms in roles.items()}
        self._users: dict[str, set[str]] = {}

    def assign(self, user: str, role: str) -> None:
        if role not in self._roles:
            raise KeyError(role)
        self._users.setdefault(user, set()).add(role)

    def revoke(self, user: str, role: str) -> None:
        self._users.get(user, set()).discard(role)

    @staticmethod
    def _grants(granted: str, wanted: str) -> bool:
        if granted == "*" or granted == wanted:
            return True
        return granted.endswith(":*") and wanted.startswith(granted[:-1])

    def can(self, user: str, permission: str) -> bool:
        return any(self._grants(p, permission) for role in self._users.get(user, ()) for p in self._roles[role])
