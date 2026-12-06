"""Statistics over parsed logs: levels, IPs, errors per hour, recent messages, time span."""

from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from log_parser import parse_log_line


def _parsed(lines):
    return [r for r in map(parse_log_line, lines) if r]


def level_counts(lines: list[str]) -> Counter:
    return Counter(r["level"] for r in _parsed(lines))


def top_ips(lines: list[str], n: int) -> list[tuple[str, int]]:
    counts = Counter(r["ip"] for r in _parsed(lines))
    return sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:n]


def errors_per_hour(lines: list[str]) -> dict[str, int]:
    buckets: defaultdict[str, int] = defaultdict(int)
    for r in _parsed(lines):
        if r["level"] == "ERROR":
            buckets[r["timestamp"].strftime("%Y-%m-%d %H:00")] += 1
    return {k: buckets[k] for k in sorted(buckets)}


def recent_messages(lines: list[str], n: int) -> list[str]:
    window: deque[str] = deque(maxlen=n)
    for r in _parsed(lines):
        window.append(r["message"])
    return list(window)


def log_span(lines: list[str]) -> timedelta:
    stamps = [r["timestamp"] for r in _parsed(lines)]
    if len(stamps) < 2:
        return timedelta(0)
    return max(stamps) - min(stamps)
