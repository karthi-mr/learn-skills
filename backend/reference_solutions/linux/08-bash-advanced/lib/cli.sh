# shellcheck shell=bash
# Usage, logging and errors — sourced by the entry script.

usage() {
  cat <<USAGE
Usage: $PROG [-h] [-n] [-k KEEP] [-x PATTERN]... SOURCE_DIR DEST_DIR

Create DEST_DIR/<name>-<timestamp>.tar.gz from SOURCE_DIR.

  -h          show this help
  -n          dry run: show what would happen, change nothing
  -k KEEP     keep only the newest KEEP archives of this source
  -x PATTERN  exclude paths matching PATTERN (repeatable)

Environment: BACKUP_TIMESTAMP overrides the timestamp (YYYYmmdd-HHMMSS).
Exit codes: 0 ok, 1 runtime error, 2 usage error, 75 another backup is running.
USAGE
}

log() { printf '%s %s: %s\n' "$(date -u +%FT%TZ)" "$PROG" "$*" >&2; }

die() {
  local code="$1"
  shift
  echo "$PROG: error: $*" >&2
  exit "$code"
}

usage_error() {
  echo "$PROG: $*" >&2
  usage >&2
  exit 2
}
