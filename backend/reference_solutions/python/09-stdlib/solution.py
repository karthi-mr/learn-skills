import re
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

LINE = re.compile(
    r"^(?P<date>\d{4}-\d{2}-\d{2}) (?P<time>\d{2}:\d{2}:\d{2}) (?P<level>[A-Z]+) "
    r"\[(?P<ip>(?:\d{1,3}\.){3}\d{1,3})\] (?P<message>.+)$"
)
EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")
IP_LAST_OCTET = re.compile(r"\b((?:\d{1,3}\.){3})\d{1,3}\b")


def parse_log_line(line: str) -> dict | None:
    m = LINE.match(line.strip())
    if not m:
        return None
    ts = datetime.strptime(f"{m['date']} {m['time']}", "%Y-%m-%d %H:%M:%S")
    return {"timestamp": ts, "level": m["level"], "ip": m["ip"], "message": m["message"]}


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


def extract_emails(text: str) -> list[str]:
    return sorted({e.lower() for e in EMAIL.findall(text)})


def mask_ips(text: str) -> str:
    return IP_LAST_OCTET.sub(r"\1xxx", text)


def to_utc(local: str, tz_name: str) -> str:
    dt = datetime.strptime(local, "%Y-%m-%d %H:%M").replace(tzinfo=ZoneInfo(tz_name))
    return dt.astimezone(timezone.utc).isoformat()
