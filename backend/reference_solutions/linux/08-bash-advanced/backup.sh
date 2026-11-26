#!/usr/bin/env bash
# Module 9 — Production Backup Tool (reference solution)
set -euo pipefail

readonly PROG="${0##*/}"

usage() {
  cat <<USAGE
Usage: $PROG [-h] [-n] [-k KEEP] [-x PATTERN]... SOURCE_DIR DEST_DIR

Create DEST_DIR/<name>-<timestamp>.tar.gz from SOURCE_DIR.

  -h          show this help
  -n          dry run: show what would happen, change nothing
  -k KEEP     keep only the newest KEEP archives of this source
  -x PATTERN  exclude paths matching PATTERN (repeatable)

Environment: BACKUP_TIMESTAMP overrides the timestamp (YYYYmmdd-HHMMSS).
Exit codes: 0 ok, 1 runtime error, 2 usage error, 75 another backup is running.
USAGE
}

log() { printf '%s %s: %s\n' "$(date -u +%FT%TZ)" "$PROG" "$*" >&2; }
die() {
  local code="$1"
  shift
  echo "$PROG: error: $*" >&2
  exit "$code"
}
usage_error() {
  echo "$PROG: $*" >&2
  usage >&2
  exit 2
}

is_archive_of() {   # is_archive_of NAME FILE
  [[ $2 == "$1"-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9].tar.gz ]]
}

main() {
  local dry_run=0 keep="" opt
  local -a excludes=()

  while getopts ":hnk:x:" opt; do
    case "$opt" in
      h) usage; exit 0 ;;
      n) dry_run=1 ;;
      k) keep="$OPTARG" ;;
      x) excludes+=("--exclude=$OPTARG") ;;
      :) usage_error "option -$OPTARG requires a value" ;;
      \?) usage_error "unknown option -$OPTARG" ;;
    esac
  done
  shift $((OPTIND - 1))

  (($# == 2)) || usage_error "expected SOURCE_DIR and DEST_DIR"
  if [[ -n $keep && ! $keep =~ ^[1-9][0-9]*$ ]]; then
    usage_error "KEEP must be a positive integer (got '$keep')"
  fi

  local src="${1%/}" dest="${2%/}"
  [[ -d $src ]] || die 1 "source directory not found: $src"
  [[ -d $dest ]] || die 1 "destination directory not found: $dest"

  local name parent ts archive
  name="$(basename "$src")"
  parent="$(dirname "$src")"
  ts="${BACKUP_TIMESTAMP:-$(date +%Y%m%d-%H%M%S)}"
  archive="$dest/$name-$ts.tar.gz"

  exec 9> "$dest/.backup.lock"
  flock -n 9 || die 75 "another backup to $dest is running"

  if ((dry_run)); then
    echo "would create $archive"
  else
    local tmp
    tmp="$(mktemp "$dest/.$name.XXXXXX.partial")"
    # shellcheck disable=SC2064  # expand $tmp now, on purpose
    trap "rm -f '$tmp'" EXIT
    tar -czf "$tmp" -C "$parent" "${excludes[@]}" "$name"
    mv -f "$tmp" "$archive"
    trap - EXIT
    log "created $archive"
  fi

  if [[ -n $keep ]]; then
    local -a archives=()
    local f
    while IFS= read -r f; do
      is_archive_of "$name" "$f" && archives+=("$f")
    done < <({ find "$dest" -maxdepth 1 -type f -name "$name-*.tar.gz" -printf '%f\n'; ((dry_run)) && echo "${archive##*/}"; } | sort -ru)
    local i
    for ((i = keep; i < ${#archives[@]}; i++)); do
      if ((dry_run)); then
        echo "would delete $dest/${archives[i]}"
      else
        rm -f -- "${dest:?}/${archives[i]}"
        log "deleted $dest/${archives[i]}"
      fi
    done
  fi

  ((dry_run)) || echo "$archive"
}

main "$@"
