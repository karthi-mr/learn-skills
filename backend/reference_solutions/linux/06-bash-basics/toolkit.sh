#!/usr/bin/env bash
# shellcheck source-path=SCRIPTDIR  # lets `shellcheck -x` find lib/
# Module 7 — Bash CLI Toolkit (reference solution)
# Usage: toolkit.sh COMMAND [ARGS...]

usage() {
  echo "Usage: $0 {greet|count|reverse|classify|fizzbuzz|filetype|sum|grade|divide} [ARGS...]" >&2
}

# The code lives in lib/, by what it does:
#   lib/common.sh   Shared helpers: errors and input checks
#   lib/text.sh     Text commands: greet, count, reverse
#   lib/numbers.sh  Number commands: classify, fizzbuzz, sum, grade, divide
#   lib/files.sh    File commands: filetype
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$here/lib/common.sh"
# shellcheck source=lib/text.sh
source "$here/lib/text.sh"
# shellcheck source=lib/numbers.sh
source "$here/lib/numbers.sh"
# shellcheck source=lib/files.sh
source "$here/lib/files.sh"

main() {
  if (($# == 0)); then
    usage
    exit 1
  fi
  local cmd="$1"
  shift
  case "$cmd" in
    greet) cmd_greet "$@" ;;
    count) cmd_count "$@" ;;
    reverse) cmd_reverse "$@" ;;
    classify) cmd_classify "$@" ;;
    fizzbuzz) cmd_fizzbuzz "$@" ;;
    filetype) cmd_filetype "$@" ;;
    sum) cmd_sum "$@" ;;
    grade) cmd_grade "$@" ;;
    divide) cmd_divide "$@" ;;
    *)
      usage
      exit 1
      ;;
  esac
}

main "$@"
