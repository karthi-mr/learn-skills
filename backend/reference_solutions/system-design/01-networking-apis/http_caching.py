"""HTTP caching: Cache-Control freshness, ETags."""


def _directives(headers: dict[str, str]) -> dict[str, str | None]:
    value = next((v for k, v in headers.items() if k.lower() == "cache-control"), "")
    out: dict[str, str | None] = {}
    for part in value.split(","):
        part = part.strip().lower()
        if not part:
            continue
        name, _, arg = part.partition("=")
        out[name.strip()] = arg.strip().strip('"') if arg else None
    return out


def is_fresh(headers: dict[str, str], age_seconds: float) -> bool:
    d = _directives(headers)
    if "no-store" in d or "no-cache" in d:
        return False
    try:
        max_age = float(d["max-age"])
    except (KeyError, TypeError, ValueError):
        return False
    return age_seconds < max_age


def _strip_weak(tag: str) -> str:
    tag = tag.strip()
    return tag[2:] if tag.upper().startswith("W/") else tag


def etag_matches(if_none_match: str | None, etag: str) -> bool:
    if not if_none_match or not if_none_match.strip():
        return False
    if if_none_match.strip() == "*":
        return True
    current = _strip_weak(etag)
    return any(_strip_weak(t) == current for t in if_none_match.split(",") if t.strip())
