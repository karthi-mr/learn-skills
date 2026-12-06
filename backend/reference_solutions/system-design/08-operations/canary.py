"""Canary analysis."""


def canary_verdict(baseline_errors: int, baseline_total: int, canary_errors: int, canary_total: int,
                   max_ratio: float = 1.5, min_requests: int = 100, min_error_rate: float = 0.001) -> str:
    if canary_total < min_requests or baseline_total == 0:
        return "wait"
    baseline_rate = baseline_errors / baseline_total
    canary_rate = canary_errors / canary_total
    if canary_rate > max(baseline_rate * max_ratio, min_error_rate):
        return "rollback"
    return "promote"
