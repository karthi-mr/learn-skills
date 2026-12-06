"""Split the big docstring files in frontend/public/pydocs/ into shards, so a hover card downloads a few KB instead
of a whole module's docs (scipy.stats, numpy, pandas.DataFrame… are hundreds of KB).

A file over LIMIT bytes becomes an index, <name>.json = {"__shards__": N, "__sigs__": {…}} (the long signatures stay
here: the parameter hints and keyword suggestions want them all), plus <name>~0.json … <name>~N-1.json, each with
the docstrings whose name hashes to it (FNV-1a, 32-bit — frontend/src/lib/pythonDocs.js does the same). Small files
are left as they are. Run after scripts/make_python_docs.sh (it calls this); running it again changes nothing.

    python3 scripts/shard_python_docs.py
"""
import json
import math
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "frontend/public/pydocs"
LIMIT = 40_000           # bytes: files smaller than this stay whole
SHARD = 24_000           # bytes of docstrings per shard, roughly (≈ 7 KB compressed)


def fnv1a(name: str) -> int:
    h = 0x811C9DC5
    for ch in name:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def shard(path: Path) -> int:
    entry = json.loads(path.read_text(encoding="utf-8"))
    if "__shards__" in entry or path.stat().st_size <= LIMIT:
        return 0
    sigs = entry.pop("__sigs__", None)
    n = max(2, math.ceil(len(json.dumps(entry, ensure_ascii=False)) / SHARD))
    parts: list[dict] = [{} for _ in range(n)]
    for name, doc in entry.items():
        parts[fnv1a(name) % n][name] = doc
    for i, part in enumerate(parts):
        (DOCS / f"{path.stem}~{i}.json").write_text(json.dumps(part, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    index = {"__shards__": n, **({"__sigs__": sigs} if sigs else {})}
    path.write_text(json.dumps(index, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return n


def main() -> None:
    done = {p.name: shard(p) for p in sorted(DOCS.glob("*.json")) if "~" not in p.stem}
    split = {k: v for k, v in done.items() if v}
    print(f"{len(split)} files split into {sum(split.values())} shards" if split else "nothing to split")


if __name__ == "__main__":
    main()
