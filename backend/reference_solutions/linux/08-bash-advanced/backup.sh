#!/usr/bin/env bash
# shellcheck source-path=SCRIPTDIR  # lets `shellcheck -x` find lib/
# Module 9 — Production Backup Tool (reference solution)
set -euo pipefail

readonly PROG="${0##*/}"

# The code lives in lib/, by what it does:
#   lib/cli.sh      Usage, logging and errors
#   lib/archive.sh  Creating and pruning archives
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/cli.sh
source "$here/lib/cli.sh"
# shellcheck source=lib/archive.sh
source "$here/lib/archive.sh"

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

  create_archive "$parent" "$name" "$archive" "$dry_run" "${excludes[@]}"
  if [[ -n $keep ]]; then
    prune_archives "$dest" "$name" "$keep" "$dry_run" "$archive"
  fi
  ((dry_run)) || echo "$archive"
}

main "$@"
