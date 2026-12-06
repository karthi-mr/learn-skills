# shellcheck shell=bash
# Process and environment helpers — sourced by the entry script.

retry() {
  local tries="$1" i status=0
  shift
  for ((i = 1; i <= tries; i++)); do
    "$@" && return 0 || status=$?
  done
  return "$status"
}

require_vars() {
  local name missing=0
  for name in "$@"; do
    if [[ -z ${!name:-} ]]; then
      echo "missing: $name" >&2
      missing=1
    fi
  done
  return "$missing"
}
