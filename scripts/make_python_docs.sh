#!/usr/bin/env sh
# Whole docstrings for the Python hover cards and parameter hints, from the sandbox's own Python (see
# scripts/make_python_completions.py --docs): one JSON file per module / class in frontend/public/pydocs/, the big
# ones then split into shards (scripts/shard_python_docs.py) so a hover card downloads a few KB.
#   ./scripts/make_python_docs.sh            (with `docker compose up` running)
set -eu
cd "$(dirname "$0")/.."
out=frontend/public/pydocs
docker compose exec -T backend python - --docs < scripts/make_python_completions.py | python3 -c '
import json, os, sys
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    if f.endswith(".json"):
        os.remove(os.path.join(out, f))
docs = json.load(sys.stdin)
total = 0
for key, entry in docs.items():
    if not entry:
        continue
    path = os.path.join(out, key + ".json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(entry, fh, separators=(",", ":"), ensure_ascii=False)
    total += os.path.getsize(path)
print(f"{len(docs)} modules and classes, {total // 1024} KB in {out}", file=sys.stderr)
' "$out"
python3 scripts/shard_python_docs.py
