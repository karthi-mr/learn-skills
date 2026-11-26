#!/usr/bin/env bash
# branches.sh — branch insights (reference solution).
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: branches.sh {ahead-behind|merged|cleanup|can-ff|conflicts} <dir> [branch] [base]" >&2; exit 64; }

merged_branches() {   # <dir> <base>
  git -C "$1" branch --merged "$2" --format='%(refname:short)' | grep -vxF "$2" | sort || true
}

cmd_ahead_behind() {
  local behind ahead
  read -r behind ahead < <(git -C "$1" rev-list --left-right --count "$3...$2")
  echo "ahead $ahead, behind $behind"
}

cmd_cleanup() {
  local dir=$1 base=$2 current name
  current=$(git -C "$dir" branch --show-current)
  while IFS= read -r name; do
    [[ -z $name ]] && continue
    case "$name" in main|master|develop|"$current") continue ;; esac
    git -C "$dir" branch -q -d "$name" && echo "deleted $name"
  done < <(merged_branches "$dir" "$base")
}

cmd_can_ff() {
  if git -C "$1" merge-base --is-ancestor "$3" "$2"; then echo yes; else echo no; exit 1; fi
}

cmd_conflicts() {
  local out
  if out=$(git -C "$1" merge-tree --write-tree --name-only --no-messages "$3" "$2"); then
    return 0
  fi
  # first line is the tree id; the rest are conflicted paths
  tail -n +2 <<<"$out" | sed '/^$/d' | sort -u
  exit 1
}

cmd=${1:-}; dir=${2:-}
[[ -n $dir ]] || usage
case "$cmd" in
  ahead-behind) [[ $# -ge 3 ]] || usage; cmd_ahead_behind "$dir" "$3" "${4:-main}" ;;
  merged)       merged_branches "$dir" "${3:-main}" ;;
  cleanup)      cmd_cleanup "$dir" "${3:-main}" ;;
  can-ff)       [[ $# -ge 3 ]] || usage; cmd_can_ff "$dir" "$3" "${4:-main}" ;;
  conflicts)    [[ $# -ge 3 ]] || usage; cmd_conflicts "$dir" "$3" "${4:-main}" ;;
  *) usage ;;
esac
