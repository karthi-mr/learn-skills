#!/bin/sh
# Adds the signed unlock codes cancelled on this copy (Admin → Overview → Codes for other copies) to
# backend/app/cancelled_codes.txt. The next image you publish carries that list, and every copy that updates to it
# refuses those codes. scripts/publish.sh runs this for you; run it alone to see the list before publishing.
set -eu
cd "$(dirname "$0")/.."
file=backend/app/cancelled_codes.txt
container="$(docker compose ps -q backend 2>/dev/null || true)"
if [ -z "$container" ]; then
  echo "⚠ The backend isn't running, so the cancelled codes in your database can't be read (start it: docker compose up -d)." >&2
  exit 1
fi
# a plain query, so it works whatever version the running backend is (before v1.0.137 nothing can be cancelled)
from_db="$(docker compose exec -T backend python -c '
from sqlalchemy import inspect, text
from app.db import engine
cols = {c["name"] for c in inspect(engine).get_columns("signed_codes")} if inspect(engine).has_table("signed_codes") else set()
if "cancelled_at" in cols:
    with engine.connect() as c:
        for (cid,) in c.execute(text("SELECT code_id FROM signed_codes WHERE cancelled_at IS NOT NULL")):
            print("P-" + cid)
')"
tmp="$(mktemp)"
{
  grep '^#' "$file" 2>/dev/null || true
  { grep -v '^#' "$file" 2>/dev/null || true; printf '%s\n' "$from_db"; } | tr -d ' \r' | grep -E '^P-[A-Z2-7]{8}$' | sort -u
} > "$tmp"
count() { grep -v '^#' "$1" 2>/dev/null | grep -c . || true; }
before="$(count "$file")"
mv "$tmp" "$file"
after="$(count "$file")"
echo "Cancelled codes in $file: $after ($((after - before)) new)"
