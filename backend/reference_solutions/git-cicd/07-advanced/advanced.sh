#!/usr/bin/env bash
# advanced.sh — power tools (reference solution).
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: advanced.sh {bisect|worktree|install-hook|blame-author} <dir> [args]" >&2; exit 64; }

cmd_bisect() {
  local dir=$1 good=$2 bad=$3 test=$4 first
  git -C "$dir" bisect start "$bad" "$good" >/dev/null
  git -C "$dir" bisect run bash -c "$test" >/dev/null 2>&1 || true
  first=$(git -C "$dir" rev-parse --verify -q refs/bisect/bad || true)
  git -C "$dir" bisect reset >/dev/null 2>&1
  [[ -n $first ]] || { echo "error: bisect failed" >&2; exit 1; }
  echo "first bad commit: $(git -C "$dir" log -1 --abbrev=7 --format='%h %s' "$first")"
}

cmd_worktree() {
  local dir=$1 branch=$2 path=$3
  if git -C "$dir" show-ref --verify -q "refs/heads/$branch"; then
    git -C "$dir" worktree add -q "$path" "$branch"
  else
    git -C "$dir" worktree add -q -b "$branch" "$path"
  fi
  echo "worktree $path on $branch"
}

cmd_install_hook() {
  local dir=$1 hooks
  hooks=$(git -C "$dir" rev-parse --path-format=absolute --git-path hooks)
  mkdir -p "$hooks"
  cat > "$hooks/pre-commit" <<'HOOK'
#!/usr/bin/env bash
# pre-commit: block secrets and large files in staged content (installed by advanced.sh)
set -uo pipefail
max=$((1024 * 1024))
status=0
while IFS= read -r -d '' file; do
  size=$(git cat-file -s ":$file")
  if (( size > max )); then
    echo "✋ $file is $size bytes (limit 1 MiB) — use Git LFS" >&2; status=1; continue
  fi
  content=$(git show ":$file" | tr -d '\0')
  if grep -qE 'AKIA[0-9A-Z]{16}' <<<"$content"; then
    echo "✋ $file contains an AWS access key id" >&2; status=1
  fi
  if grep -qE -- '-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----' <<<"$content"; then
    echo "✋ $file contains a private key" >&2; status=1
  fi
done < <(git diff --cached --name-only --diff-filter=ACMR -z)
(( status == 0 )) || echo "commit blocked by pre-commit hook" >&2
exit $status
HOOK
  chmod +x "$hooks/pre-commit"
  echo "installed pre-commit hook"
}

cmd_blame_author() {
  git -C "$1" blame --line-porcelain HEAD -- "$2" \
    | sed -n 's/^author //p' | sort | uniq -c \
    | sed -E 's/^ *([0-9]+) /\1\t/' | sort -t$'\t' -k1,1nr -k2,2 | tr '\t' ' '
}

case "${1:-}" in
  bisect)       [[ $# -eq 5 ]] || usage; cmd_bisect "$2" "$3" "$4" "$5" ;;
  worktree)     [[ $# -eq 4 ]] || usage; cmd_worktree "$2" "$3" "$4" ;;
  install-hook) [[ $# -eq 2 ]] || usage; cmd_install_hook "$2" ;;
  blame-author) [[ $# -eq 3 ]] || usage; cmd_blame_author "$2" "$3" ;;
  *) usage ;;
esac
