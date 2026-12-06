# shellcheck shell=bash
# Creating and pruning archives — sourced by the entry script.

is_archive_of() {   # is_archive_of NAME FILE
  [[ $2 == "$1"-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9].tar.gz ]]
}

create_archive() {   # create_archive PARENT NAME ARCHIVE DRY_RUN [TAR_EXCLUDES...]
  local parent="$1" name="$2" archive="$3" dry_run="$4"
  shift 4
  if ((dry_run)); then
    echo "would create $archive"
    return 0
  fi
  local tmp
  tmp="$(mktemp "$(dirname "$archive")/.$name.XXXXXX.partial")"
  # shellcheck disable=SC2064  # expand $tmp now, on purpose
  trap "rm -f '$tmp'" EXIT
  tar -czf "$tmp" -C "$parent" "$@" "$name"
  mv -f "$tmp" "$archive"
  trap - EXIT
  log "created $archive"
}

prune_archives() {   # prune_archives DEST NAME KEEP DRY_RUN NEW_ARCHIVE
  local dest="$1" name="$2" keep="$3" dry_run="$4" archive="$5"
  local -a archives=()
  local f i
  while IFS= read -r f; do
    is_archive_of "$name" "$f" && archives+=("$f")
  done < <({ find "$dest" -maxdepth 1 -type f -name "$name-*.tar.gz" -printf '%f\n'; ((dry_run)) && echo "${archive##*/}"; } | sort -ru)
  for ((i = keep; i < ${#archives[@]}; i++)); do
    if ((dry_run)); then
      echo "would delete $dest/${archives[i]}"
    else
      rm -f -- "${dest:?}/${archives[i]}"
      log "deleted $dest/${archives[i]}"
    fi
  done
}
