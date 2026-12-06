"""Availability: downtime, serial and redundant components."""

from traffic import SECONDS_PER_DAY


SECONDS_PER_YEAR = 365 * SECONDS_PER_DAY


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
