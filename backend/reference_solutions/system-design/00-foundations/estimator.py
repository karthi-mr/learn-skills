"""Capacity Estimator — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   traffic.py             Traffic maths: QPS, peak load, bandwidth, servers needed
#   storage_math.py        Storage sizes and human-readable bytes
#   availability.py        Availability: downtime, serial and redundant components

from traffic import SECONDS_PER_DAY, average_qps, peak_qps, bandwidth_mbps, servers_needed
from storage_math import UNITS, storage_bytes, human_bytes
from availability import SECONDS_PER_YEAR, downtime_seconds_per_year, serial_availability, redundant_availability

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


__all__ = [
    "SECONDS_PER_DAY",
    "average_qps",
    "peak_qps",
    "bandwidth_mbps",
    "servers_needed",
    "UNITS",
    "storage_bytes",
    "human_bytes",
    "SECONDS_PER_YEAR",
    "downtime_seconds_per_year",
    "serial_availability",
    "redundant_availability",
    "estimate",
]
