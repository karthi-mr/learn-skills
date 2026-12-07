#!/bin/sh
# Restore the database from a backup made by the `backup` service (./backups/skillforge-YYYYMMDD-HHMM.dump).
# EVERYTHING in the current database is replaced by the backup. The backend is stopped while it runs.
#   scripts/restore-backup.sh backups/skillforge-20261207-0300.dump
set -eu
cd "$(dirname "$0")/.."
file="${1:-}"
[ -f "$file" ] || { echo "usage: $0 backups/skillforge-YYYYMMDD-HHMM.dump" >&2; ls backups/*.dump 2>/dev/null; exit 1; }
echo "This replaces ALL accounts, progress and courses in the database with the backup $file."
printf 'Type RESTORE to continue: '
read -r answer
[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
docker compose up -d db
docker compose stop backend
docker compose cp "$file" db:/tmp/restore.dump
docker compose exec -T db pg_restore --clean --if-exists --no-owner -U skillforge -d skillforge /tmp/restore.dump
docker compose exec -T db rm -f /tmp/restore.dump
docker compose start backend
echo "Restored from $file."
