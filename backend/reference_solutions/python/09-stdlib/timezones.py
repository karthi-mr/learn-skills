"""Time-zone conversion."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo


def to_utc(local: str, tz_name: str) -> str:
    dt = datetime.strptime(local, "%Y-%m-%d %H:%M").replace(tzinfo=ZoneInfo(tz_name))
    return dt.astimezone(timezone.utc).isoformat()
