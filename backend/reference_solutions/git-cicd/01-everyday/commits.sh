#!/usr/bin/env bash
# commits.sh — everyday history & undo helpers (reference solution).
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: commits.sh {authors|files|undo|revert|ignored} <dir> [rev]" >&2; exit 64; }

cmd_authors() {
  git -C "$1" log --format='%an' \
    | sort | uniq -c \
    | sed -E 's/^ *([0-9]+) /\1\t/' \
    | sort -t$'\t' -k1,1nr -k2,2 \
    | tr '\t' ' '
}

cmd_files() {
  git -C "$1" show --no-renames --name-status --format= "$2" \
    | sort -t$'\t' -k2,2 \
    | tr '\t' ' '
}

cmd_undo() {
  local dir=$1 line
  if ! git -C "$dir" rev-parse --verify -q HEAD~1 >/dev/null; then
    echo "error: nothing to undo" >&2; exit 1
  fi
  line=$(git -C "$dir" log -1 --format='%h %s' --abbrev=7)
  git -C "$dir" reset -q --soft HEAD~1
  echo "undid $line"
}

cmd_revert() {
  git -C "$1" revert --no-edit "$2" >/dev/null
  git -C "$1" log -1 --format=%s
}

cmd_ignored() {
  git -C "$1" ls-files --others --ignored --exclude-standard | sort
}

[[ $# -ge 2 ]] || usage
case "$1" in
  authors) cmd_authors "$2" ;;
  files)   [[ $# -eq 3 ]] || usage; cmd_files "$2" "$3" ;;
  undo)    cmd_undo "$2" ;;
  revert)  [[ $# -eq 3 ]] || usage; cmd_revert "$2" "$3" ;;
  ignored) cmd_ignored "$2" ;;
  *) usage ;;
esac
