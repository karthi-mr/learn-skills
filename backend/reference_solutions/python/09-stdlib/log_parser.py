"""Parsing a log line with a regular expression."""

import re
from datetime import datetime, timedelta, timezone


LINE = re.compile(
    r"^(?P<date>\d{4}-\d{2}-\d{2}) (?P<time>\d{2}:\d{2}:\d{2}) (?P<level>[A-Z]+) "
    r"\[(?P<ip>(?:\d{1,3}\.){3}\d{1,3})\] (?P<message>.+)$"
)


def parse_log_line(line: str) -> dict | None:
    m = LINE.match(line.strip())
    if not m:
        return None
    ts = datetime.strptime(f"{m['date']} {m['time']}", "%Y-%m-%d %H:%M:%S")
    return {"timestamp": ts, "level": m["level"], "ip": m["ip"], "message": m["message"]}
