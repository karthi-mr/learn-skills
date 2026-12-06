# shellcheck shell=bash
# Shared helpers: errors and input checks — sourced by the entry script.

die() {
  local code="$1"
  shift
  echo "error: $*" >&2
  exit "$code"
}

is_int() {
  [[ $1 =~ ^-?[0-9]+$ ]]
}
