"""Short-links store — see the brief for the exact keys and rules."""
import string

from conn import get_client

r = get_client()
ALPHABET = string.digits + string.ascii_letters      # base62: 0-9, a-z, A-Z
DAY = 86_400


def base62(n: int) -> str:
    out = ""
    while True:
        n, rem = divmod(n, 62)
        out = ALPHABET[rem] + out
        if n == 0:
            return out


def create_link(url: str, ttl_days: int | None = None) -> str:
    if not url.startswith(("http://", "https://")):
        raise ValueError("URL must start with http:// or https://")
    code = base62(r.incr("links:next_id"))
    r.set(f"link:{code}", url, ex=ttl_days * DAY if ttl_days else None)
    return code


def resolve(code: str) -> str | None:
    url = r.get(f"link:{code}")
    if url is None:
        return None
    counter = f"link:{code}:clicks"
    r.incr(counter)
    remaining = r.ttl(f"link:{code}")
    if remaining > 0:
        r.expire(counter, remaining)
    return url


def clicks(code: str) -> int:
    return int(r.get(f"link:{code}:clicks") or 0)


def extend(code: str, days: int | None) -> bool:
    key, counter = f"link:{code}", f"link:{code}:clicks"
    if not r.exists(key):
        return False
    for k in (key, counter):
        if days is None:
            r.persist(k)
        else:
            r.expire(k, days * DAY)
    return True


def delete_link(code: str) -> bool:
    existed = r.exists(f"link:{code}") == 1
    r.delete(f"link:{code}", f"link:{code}:clicks")
    return existed


def stats() -> dict:
    links = total = 0
    for key in set(r.scan_iter(match="link:*", count=500)):
        if key.endswith(":clicks"):
            total += int(r.get(key) or 0)
        else:
            links += 1
    return {"links": links, "total_clicks": total}
