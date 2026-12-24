#!/usr/bin/env bash
# rewrite.sh — history surgery helpers (reference solution).
set -euo pipefail
export GIT_EDITOR=: GIT_SEQUENCE_EDITOR=:

usage() { echo "usage: rewrite.sh {squash|fixup|reword|drop|recover} <dir> [args]" >&2; exit 64; }

cmd_squash() {
  local dir=$1 n=$2 msg=$3
  [[ $n =~ ^[0-9]+$ ]] && (( n >= 2 )) || { echo "error: n must be >= 2" >&2; exit 1; }
  git -C "$dir" rev-parse --verify -q "HEAD~$n" >/dev/null || { echo "error: not enough commits" >&2; exit 1; }
  git -C "$dir" reset -q --soft "HEAD~$n"
  git -C "$dir" commit -q -m "$msg"
}

cmd_fixup() {
  local dir=$1 sha=$2
  git -C "$dir" commit -q --fixup="$sha"
  git -C "$dir" rebase -q -i --autosquash "$sha~1"
}

cmd_reword() { git -C "$1" commit -q --amend --allow-empty -m "$2"; }

cmd_drop() { git -C "$1" rebase -q --onto "$2~1" "$2"; }

cmd_recover() {
  local dir=$1 branch=$2 tip
  # Reflog is newest-first: the entry AFTER "moving from <branch> to …" is where HEAD (= the branch tip) was.
  # awk reads to the end instead of exiting at the match: with pipefail, git failing to write to a closed pipe would
  # end the script (exit code 141), but only now and then.
  tip=$(git -C "$dir" reflog --format='%H %gs' | awk -v b="$branch" '
    found == 1 { print $1; found = 2 }
    !found && index($0, "moving from " b " to ") { found = 1 }')
  [[ -n $tip ]] || { echo "error: no reflog entry for $branch" >&2; exit 1; }
  git -C "$dir" branch "$branch" "$tip"
  echo "recovered $branch at ${tip:0:7}"
}

case "${1:-}" in
  squash)  [[ $# -eq 4 ]] || usage; cmd_squash "$2" "$3" "$4" ;;
  fixup)   [[ $# -eq 3 ]] || usage; cmd_fixup "$2" "$3" ;;
  reword)  [[ $# -eq 3 ]] || usage; cmd_reword "$2" "$3" ;;
  drop)    [[ $# -eq 3 ]] || usage; cmd_drop "$2" "$3" ;;
  recover) [[ $# -eq 3 ]] || usage; cmd_recover "$2" "$3" ;;
  *) usage ;;
esac
