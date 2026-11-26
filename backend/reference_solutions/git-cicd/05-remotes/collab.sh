#!/usr/bin/env bash
# collab.sh — teamwork helpers (reference solution).
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: collab.sh {publish|sync-fork|prune|pr-ready} <dir> [base]" >&2; exit 64; }

current_branch() { git -C "$1" branch --show-current; }

cmd_publish() {
  local dir=$1 branch
  branch=$(current_branch "$dir")
  [[ -n $branch ]] || { echo "error: detached HEAD — create a branch first" >&2; exit 1; }
  git -C "$dir" push -q -u origin "$branch"
  echo "published $branch to origin"
}

cmd_sync_fork() {
  local dir=$1 up
  git -C "$dir" fetch -q upstream
  up=$(git -C "$dir" rev-parse upstream/main)
  if ! git -C "$dir" merge-base --is-ancestor main "$up"; then
    echo "error: main has diverged from upstream" >&2; exit 1
  fi
  # Move main without checking it out (works from any branch; refuses non-fast-forward by design).
  if [[ $(current_branch "$dir") == main ]]; then
    git -C "$dir" merge -q --ff-only "$up"
  else
    git -C "$dir" update-ref -m "sync-fork" refs/heads/main "$up"
  fi
  git -C "$dir" push -q origin main
  echo "main is up to date with upstream (${up:0:7})"
}

cmd_prune() {
  local dir=$1 current name track
  current=$(current_branch "$dir")
  git -C "$dir" fetch -q --prune origin
  git -C "$dir" for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads \
    | sort \
    | while read -r name track; do
        [[ $track == "[gone]" && $name != "$current" ]] || continue
        git -C "$dir" branch -q -D "$name" && echo "deleted $name"
      done
}

cmd_pr_ready() {
  local dir=$1 base=$2 branch ok=0
  branch=$(current_branch "$dir")
  check() { if "$@" >/dev/null 2>&1; then echo "$name: ok"; else echo "$name: fail"; ok=1; fi; }
  name=clean;      check test -z "$(git -C "$dir" status --porcelain)"
  name=not-base;   check test "$branch" != "$base"
  name=pushed;     check eval '[[ $(git -C "$dir" rev-list --count "@{upstream}..HEAD" 2>/dev/null || echo x) == 0 ]]'
  git -C "$dir" fetch -q origin 2>/dev/null || true
  name=up-to-date; check git -C "$dir" merge-base --is-ancestor "origin/$base" HEAD
  return $ok
}

cmd=${1:-}; dir=${2:-}
[[ -n $dir ]] || usage
case "$cmd" in
  publish)   cmd_publish "$dir" ;;
  sync-fork) cmd_sync_fork "$dir" ;;
  prune)     cmd_prune "$dir" ;;
  pr-ready)  cmd_pr_ready "$dir" "${3:-main}" ;;
  *) usage ;;
esac
