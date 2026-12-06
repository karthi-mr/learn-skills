"""Storage sizes and human-readable bytes."""

UNITS = ["B", "KB", "MB", "GB", "TB", "PB", "EB"]


def storage_bytes(items_per_day: int, bytes_per_item: int, years: float, replication: int = 1) -> int:
    return round(items_per_day * bytes_per_item * 365 * years * replication)


def human_bytes(n: float) -> str:
    power = 0
    while power < len(UNITS) - 1 and n >= 1000 ** (power + 1):
        power += 1
    return f"{n / 1000 ** power:.1f} {UNITS[power]}"
