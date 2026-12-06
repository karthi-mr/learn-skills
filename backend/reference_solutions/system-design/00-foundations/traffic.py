"""Traffic maths: QPS, peak load, bandwidth, servers needed."""

import math


SECONDS_PER_DAY = 86_400


def average_qps(daily_active_users: int, requests_per_user_per_day: float) -> float:
    return daily_active_users * requests_per_user_per_day / SECONDS_PER_DAY


def peak_qps(average: float, peak_factor: float = 3.0) -> float:
    if peak_factor < 1:
        raise ValueError("peak_factor must be >= 1")
    return average * peak_factor


def bandwidth_mbps(qps: float, bytes_per_request: int) -> float:
    return qps * bytes_per_request * 8 / 1_000_000


def servers_needed(peak: float, qps_per_server: float, headroom: float = 0.3) -> int:
    if not 0 <= headroom < 1:
        raise ValueError("headroom must be in [0, 1)")
    return max(1, math.ceil(peak / (qps_per_server * (1 - headroom))))
