"""SLOs: burn rates, paging, error budgets."""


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
