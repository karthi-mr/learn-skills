"""Capacity Estimator — reference solution."""
import math

SECONDS_PER_DAY = 86_400
SECONDS_PER_YEAR = 365 * SECONDS_PER_DAY
UNITS = ["B", "KB", "MB", "GB", "TB", "PB", "EB"]


def average_qps(daily_active_users: int, requests_per_user_per_day: float) -> float:
    return daily_active_users * requests_per_user_per_day / SECONDS_PER_DAY


def peak_qps(average: float, peak_factor: float = 3.0) -> float:
    if peak_factor < 1:
        raise ValueError("peak_factor must be >= 1")
    return average * peak_factor


def storage_bytes(items_per_day: int, bytes_per_item: int, years: float, replication: int = 1) -> int:
    return round(items_per_day * bytes_per_item * 365 * years * replication)


def human_bytes(n: float) -> str:
    power = 0
    while power < len(UNITS) - 1 and n >= 1000 ** (power + 1):
        power += 1
    return f"{n / 1000 ** power:.1f} {UNITS[power]}"


def bandwidth_mbps(qps: float, bytes_per_request: int) -> float:
    return qps * bytes_per_request * 8 / 1_000_000


def servers_needed(peak: float, qps_per_server: float, headroom: float = 0.3) -> int:
    if not 0 <= headroom < 1:
        raise ValueError("headroom must be in [0, 1)")
    return max(1, math.ceil(peak / (qps_per_server * (1 - headroom))))


def downtime_seconds_per_year(availability_percent: float) -> float:
    if not 0 <= availability_percent <= 100:
        raise ValueError("availability must be between 0 and 100")
    return (100 - availability_percent) / 100 * SECONDS_PER_YEAR


def serial_availability(*parts: float) -> float:
    result = 1.0
    for a in parts:
        result *= a
    return result


def redundant_availability(a: float, copies: int) -> float:
    if copies < 1:
        raise ValueError("copies must be >= 1")
    return 1 - (1 - a) ** copies


def estimate(spec: dict) -> dict:
    dau = spec["dau"]
    read_qps = average_qps(dau, spec["reads_per_user"])
    write_qps = average_qps(dau, spec["writes_per_user"])
    peak = peak_qps(read_qps + write_qps, spec.get("peak_factor", 3.0))
    stored = storage_bytes(dau * spec["writes_per_user"], spec["bytes_per_write"], spec["retention_years"], spec["replication"])
    return {
        "read_qps": read_qps,
        "write_qps": write_qps,
        "peak_qps": peak,
        "storage": human_bytes(stored),
        "servers": servers_needed(peak, spec["qps_per_server"], spec.get("headroom", 0.3)),
    }
