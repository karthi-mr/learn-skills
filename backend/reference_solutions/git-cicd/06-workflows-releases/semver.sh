#!/usr/bin/env bash
# semver.sh — Conventional Commits release helper (reference solution).
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: semver.sh {next|changelog|release} <dir> | semver.sh lint <file>" >&2; exit 64; }

HEADER_RE='^([a-z]+)(\(([a-z0-9-]+)\))?(!)?: (.+)$'

last_tag() {
  git -C "$1" tag --merged HEAD | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n1 || true
}

# Emit one line per commit since the last release, oldest first: "<kind>\t<sha7>\t<scope>\t<description>"
# kind: breaking | feat | fix | other
commits() {
  local dir=$1 tag range sha subject body kind scope desc
  tag=$(last_tag "$dir")
  range=${tag:+$tag..}HEAD
  while IFS=$'\x1f' read -r -d '' sha subject body; do
    sha=${sha#$'\n'}
    kind=other scope="" desc=$subject
    if [[ $subject =~ $HEADER_RE ]]; then
      scope=${BASH_REMATCH[3]} desc=${BASH_REMATCH[5]}
      case ${BASH_REMATCH[1]} in feat) kind=feat ;; fix|perf) kind=fix ;; esac
      if [[ -n ${BASH_REMATCH[4]} ]] || grep -q '^BREAKING[ -]CHANGE:' <<<"$body"; then kind=breaking; fi
    fi
    printf '%s\t%s\t%s\t%s\n' "$kind" "$sha" "$scope" "$desc"
  done < <(git -C "$dir" log --reverse -z --abbrev=7 --format='%h%x1f%s%x1f%b' "$range")
}

next_version() {
  local dir=$1 tag kinds ma mi pa
  tag=$(last_tag "$dir"); tag=${tag:-v0.0.0}
  IFS=. read -r ma mi pa <<<"${tag#v}"
  kinds=$(commits "$dir" | cut -f1)
  if   grep -qx breaking <<<"$kinds"; then echo "v$((ma + 1)).0.0"
  elif grep -qx feat     <<<"$kinds"; then echo "v$ma.$((mi + 1)).0"
  elif grep -qx fix      <<<"$kinds"; then echo "v$ma.$mi.$((pa + 1))"
  else return 1; fi
}

cmd_next() { next_version "$1" || { echo "no release"; exit 1; }; }

cmd_changelog() {
  local all first=1 kind title
  all=$(commits "$1")
  for kind in breaking feat fix; do
    case $kind in breaking) title="Breaking Changes" ;; feat) title="Features" ;; fix) title="Bug Fixes" ;; esac
    section=$(awk -F'\t' -v k="$kind" '$1 == k { if ($3 != "") printf "- **%s:** %s (%s)\n", $3, $4, $2; else printf "- %s (%s)\n", $4, $2 }' <<<"$all")
    [[ -n $section ]] || continue
    (( first )) || echo
    first=0
    echo "### $title"
    echo "$section"
  done
}

cmd_release() {
  local v
  v=$(next_version "$1") || { echo "no release"; exit 1; }
  git -C "$1" tag -a "$v" -m "Release $v"
  echo "$v"
}

cmd_lint() {
  local subject second
  mapfile -t lines < <(grep -v '^#' "$1" || true)
  subject=${lines[0]:-}
  second=${lines[1]-}
  fail() { echo "error: $*" >&2; exit 1; }
  [[ -n $subject ]] || fail "empty commit message"
  [[ $subject =~ ^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?:\ [^[:space:]].*$ ]] \
    || fail "subject must look like 'type(scope): description'"
  (( ${#subject} <= 72 )) || fail "subject is longer than 72 characters"
  [[ ${#lines[@]} -lt 2 || -z $second ]] || fail "line 2 must be blank"
  echo ok
}

case "${1:-}" in
  next)      [[ $# -eq 2 ]] || usage; cmd_next "$2" ;;
  changelog) [[ $# -eq 2 ]] || usage; cmd_changelog "$2" ;;
  release)   [[ $# -eq 2 ]] || usage; cmd_release "$2" ;;
  lint)      [[ $# -eq 2 ]] || usage; cmd_lint "$2" ;;
  *) usage ;;
esac
