#!/usr/bin/env bash
# release.sh [--dry-run] <repo-dir> — automated SemVer release (reference solution).
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: release.sh [--dry-run] <repo-dir>" >&2; exit 64; }

DRY=0
[[ ${1:-} == --dry-run ]] && { DRY=1; shift; }
[[ $# -eq 1 ]] || usage
DIR=$1
g() { git -C "$DIR" "$@"; }

# 1. Safety checks
[[ -z $(g status --porcelain) ]] || { echo "error: working tree is not clean" >&2; exit 1; }
[[ $(g branch --show-current) == main ]] || { echo "error: releases are cut from main" >&2; exit 1; }

# 2. Commits since the last release, classified
HEADER_RE='^([a-z]+)(\(([a-z0-9-]+)\))?(!)?: (.+)$'
last=$(g tag --merged HEAD | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n1 || true)
commits=""
while IFS=$'\x1f' read -r -d '' sha subject body; do
  sha=${sha#$'\n'}
  kind=other scope="" desc=$subject
  if [[ $subject =~ $HEADER_RE ]]; then
    scope=${BASH_REMATCH[3]} desc=${BASH_REMATCH[5]}
    case ${BASH_REMATCH[1]} in feat) kind=feat ;; fix|perf) kind=fix ;; esac
    if [[ -n ${BASH_REMATCH[4]} ]] || grep -q '^BREAKING[ -]CHANGE:' <<<"$body"; then kind=breaking; fi
  fi
  commits+=$(printf '%s\t%s\t%s\t%s' "$kind" "$sha" "$scope" "$desc")$'\n'
done < <(g log --reverse -z --abbrev=7 --format='%h%x1f%s%x1f%b' "${last:+$last..}HEAD")

IFS=. read -r MA MI PA <<<"${last:-v0.0.0}"; MA=${MA#v}
kinds=$(cut -f1 <<<"$commits")
if   grep -qx breaking <<<"$kinds"; then next="v$((MA + 1)).0.0"
elif grep -qx feat     <<<"$kinds"; then next="v$MA.$((MI + 1)).0"
elif grep -qx fix      <<<"$kinds"; then next="v$MA.$MI.$((PA + 1))"
else echo "nothing to release"; exit 0; fi

# 3. Release notes
notes() {
  local first=1 kind title section
  for kind in breaking feat fix; do
    case $kind in breaking) title="Breaking Changes" ;; feat) title="Features" ;; fix) title="Bug Fixes" ;; esac
    section=$(awk -F'\t' -v k="$kind" '$1 == k { if ($3 != "") printf "- **%s:** %s (%s)\n", $3, $4, $2; else printf "- %s (%s)\n", $4, $2 }' <<<"$commits")
    [[ -n $section ]] || continue
    (( first )) || echo
    first=0
    printf '### %s\n%s\n' "$title" "$section"
  done
}

# 4. Dry run
if (( DRY )); then
  printf 'would release %s\n\n' "$next"
  notes
  exit 0
fi

# 5. CHANGELOG.md, release commit, annotated tag
date=${RELEASE_DATE:-$(date -u +%F)}
file="$DIR/CHANGELOG.md"
previous=""
if [[ -f $file ]]; then
  previous=$(sed '1{/^# Changelog[[:space:]]*$/d}' "$file" | sed -e '/./,$!d')   # drop heading + leading blanks
fi
{
  printf '# Changelog\n\n## %s (%s)\n\n' "$next" "$date"
  notes
  [[ -n $previous ]] && printf '\n%s\n' "$previous"
} > "$file.tmp"
mv "$file.tmp" "$file"

g add CHANGELOG.md
g commit -q -m "chore(release): $next" -- CHANGELOG.md
g tag -a "$next" -m "Release $next"
echo "released $next"
