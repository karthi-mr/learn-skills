"""Redis config & health auditor — see the brief for the exact rules."""

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}
MIB = 1024 * 1024
DANGEROUS = ("FLUSHALL", "FLUSHDB", "CONFIG")


def _unquote(arg: str) -> str:
    return arg[1:-1] if len(arg) >= 2 and arg[0] == arg[-1] == '"' else arg


def parse_conf(text: str) -> dict[str, list[str]]:
    conf: dict[str, list[str]] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        directive, *args = line.split()
        conf.setdefault(directive.lower(), []).append(" ".join(_unquote(a) for a in args))
    return conf


def _number(value: str):
    try:
        return int(value)
    except ValueError:
        pass
    try:
        return float(value)
    except ValueError:
        return value


def parse_info(text: str) -> dict:
    info = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        key, value = line.split(":", 1)
        parts = value.split(",")
        if value and all("=" in p for p in parts):
            info[key] = {k: _number(v) for k, v in (p.split("=", 1) for p in parts)}
        else:
            info[key] = _number(value)
    return info


def memory_report(info: dict) -> dict:
    used = info.get("used_memory", 0)
    limit = info.get("maxmemory") or 0
    hits, misses = info.get("keyspace_hits", 0), info.get("keyspace_misses", 0)
    return {
        "used_mb": round(used / MIB, 1),
        "max_mb": round(limit / MIB, 1) if limit else None,
        "usage_pct": round(used / limit * 100, 1) if limit else None,
        "fragmentation": info.get("mem_fragmentation_ratio"),
        "evicted": info.get("evicted_keys", 0),
        "hit_rate": round(hits / (hits + misses), 3) if hits + misses else None,
    }


def _last(conf: dict, name: str):
    values = conf.get(name)
    return values[-1] if values else None


def audit(conf: dict[str, list[str]], info: dict) -> list[dict]:
    found: dict[str, tuple[str, str]] = {}

    def flag(code, severity, message):
        found[code] = (severity, message)

    has_acl = bool(_last(conf, "aclfile"))
    if not _last(conf, "requirepass") and not has_acl:
        flag("NO_AUTH", "critical", "No password or ACL file: anyone who can connect has full access.")
    if any("0.0.0.0" in v or "*" in v for v in conf.get("bind", [])):
        flag("BIND_ALL", "critical", "Redis listens on all interfaces; bind it to private addresses.")
    if (_last(conf, "protected-mode") or "").lower() == "no":
        flag("PROTECTED_MODE_OFF", "warning", "protected-mode is off.")
    renamed = {v.split()[0].upper() for v in conf.get("rename-command", []) if v.split()}
    if not has_acl and any(cmd not in renamed for cmd in DANGEROUS):
        flag("DANGEROUS_COMMANDS", "warning", "FLUSHALL, FLUSHDB and CONFIG should be renamed or restricted by ACLs.")
    if (_last(conf, "maxmemory") or "0").strip() in ("", "0"):
        flag("NO_MAXMEMORY", "warning", "No maxmemory limit set.")
    if (_last(conf, "appendonly") or "").lower() != "yes" and not any(v.strip() for v in conf.get("save", [])):
        flag("NO_PERSISTENCE", "warning", "Neither AOF nor RDB snapshots are enabled.")
    if (_last(conf, "appendfsync") or "").lower() == "always":
        flag("APPENDFSYNC_ALWAYS", "info", "appendfsync always is very slow; everysec is the usual choice.")

    mem = memory_report(info)
    if mem["usage_pct"] is not None:
        if mem["usage_pct"] >= 90:
            flag("MEMORY_CRITICAL", "critical", f"Memory at {mem['usage_pct']}% of maxmemory.")
        elif mem["usage_pct"] >= 75:
            flag("MEMORY_HIGH", "warning", f"Memory at {mem['usage_pct']}% of maxmemory.")
    frag = mem["fragmentation"]
    if frag is not None and frag < 1.0:
        flag("SWAPPING", "critical", "Fragmentation ratio below 1: Redis is being swapped to disk.")
    if frag is not None and frag > 1.5:
        flag("FRAGMENTATION", "warning", f"Fragmentation ratio {frag} wastes memory.")
    if mem["evicted"] > 0:
        flag("EVICTIONS", "info", f"{mem['evicted']} keys have been evicted.")
    lookups = info.get("keyspace_hits", 0) + info.get("keyspace_misses", 0)
    if mem["hit_rate"] is not None and lookups >= 1000 and mem["hit_rate"] < 0.8:
        flag("LOW_HIT_RATE", "warning", f"Cache hit rate is only {mem['hit_rate']}.")
    status = info.get("rdb_last_bgsave_status")
    if status is not None and status != "ok":
        flag("BGSAVE_FAILED", "critical", "The last background save failed.")

    return [{"code": code, "severity": sev, "message": msg}
            for code, (sev, msg) in sorted(found.items(), key=lambda kv: (SEVERITY_ORDER[kv[1][0]], kv[0]))]
