#!/usr/bin/env bash
# vc.sh — a tiny repository toolkit (reference solution).
set -euo pipefail

usage() { echo "usage: vc.sh {init <dir> <name>|summary <dir>|last <dir>|is-clean <dir>}" >&2; exit 64; }

require_repo() {
  git -C "$1" rev-parse --git-dir >/dev/null 2>&1 || { echo "error: not a git repository" >&2; exit 2; }
}

cmd_init() {
  local dir=$1 name=$2
  if git -C "$dir" rev-parse --git-dir >/dev/null 2>&1; then
    echo "error: already a git repository" >&2; exit 1
  fi
  mkdir -p "$dir"
  git -C "$dir" init -q -b main
  printf '# %s\n' "$name" > "$dir/README.md"
  printf '%s\n' .env node_modules/ '*.log' __pycache__/ dist/ > "$dir/.gitignore"
  git -C "$dir" add README.md .gitignore
  git -C "$dir" commit -q -m "chore: initial commit"
  echo "initialised $name in $dir"
}

cmd_summary() {
  local dir=$1 branch
  require_repo "$dir"
  branch=$(git -C "$dir" branch --show-current)
  echo "branch: ${branch:-HEAD}"
  git -C "$dir" status --porcelain | awk '
    substr($0,1,2) == "??" { u++; next }
    substr($0,1,1) != " " { s++ }
    substr($0,2,1) != " " { m++ }
    END { printf "staged: %d\nmodified: %d\nuntracked: %d\n", s, m, u }'
}

cmd_last() {
  local dir=$1
  require_repo "$dir"
  git -C "$dir" rev-parse --verify -q HEAD >/dev/null || { echo "no commits yet" >&2; exit 1; }
  git -C "$dir" log -1 --format='%h %s (%an)' --abbrev=7
}

cmd_is_clean() {
  local dir=$1
  require_repo "$dir"
  [[ -z $(git -C "$dir" status --porcelain) ]]
}

case "${1:-}" in
  init)     [[ $# -eq 3 ]] || usage; cmd_init "$2" "$3" ;;
  summary)  [[ $# -eq 2 ]] || usage; cmd_summary "$2" ;;
  last)     [[ $# -eq 2 ]] || usage; cmd_last "$2" ;;
  is-clean) [[ $# -eq 2 ]] || usage; cmd_is_clean "$2" ;;
  *) usage ;;
esac
