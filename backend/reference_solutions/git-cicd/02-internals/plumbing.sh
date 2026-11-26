#!/usr/bin/env bash
# plumbing.sh — explore Git's object database (reference solution).
set -euo pipefail

usage() { echo "usage: plumbing.sh {type|hash|tree|parents|objects|make-commit} ..." >&2; exit 64; }

cmd_type()    { git -C "$1" cat-file -t "$2"; }

cmd_hash() {
  local file=$1 size
  size=$(wc -c < "$file" | tr -d ' ')
  { printf 'blob %s\0' "$size"; cat "$file"; } | sha1sum | cut -d' ' -f1
}

cmd_tree()    { git -C "$1" ls-tree "$2" | awk -F'\t' '{ split($1, m, " "); print m[2], $2 }'; }

cmd_parents() { git -C "$1" rev-list --parents -n1 "$2" | awk '{ print NF - 1 }'; }

cmd_objects() {
  git -C "$1" cat-file --batch-all-objects --batch-check='%(objecttype)' \
    | awk '{ n[$1]++ } END { printf "blob: %d\ntree: %d\ncommit: %d\ntag: %d\n", n["blob"], n["tree"], n["commit"], n["tag"] }'
}

cmd_make_commit() {
  local dir=$1 msg=$2 tree branch commit
  local -a parent=()
  tree=$(git -C "$dir" write-tree)
  if head=$(git -C "$dir" rev-parse --verify -q HEAD); then parent=(-p "$head"); fi
  commit=$(printf '%s\n' "$msg" | git -C "$dir" commit-tree "$tree" "${parent[@]}")
  branch=$(git -C "$dir" symbolic-ref HEAD)
  git -C "$dir" update-ref -m "make-commit: $msg" "$branch" "$commit"
  echo "$commit"
}

case "${1:-}" in
  type)        [[ $# -eq 3 ]] || usage; cmd_type "$2" "$3" ;;
  hash)        [[ $# -eq 2 ]] || usage; cmd_hash "$2" ;;
  tree)        [[ $# -eq 3 ]] || usage; cmd_tree "$2" "$3" ;;
  parents)     [[ $# -eq 3 ]] || usage; cmd_parents "$2" "$3" ;;
  objects)     [[ $# -eq 2 ]] || usage; cmd_objects "$2" ;;
  make-commit) [[ $# -eq 3 ]] || usage; cmd_make_commit "$2" "$3" ;;
  *) usage ;;
esac
