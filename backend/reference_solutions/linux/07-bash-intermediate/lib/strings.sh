# shellcheck shell=bash
# String helpers — sourced by the entry script.

trim() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s\n' "$s"
}

slugify() {
  local s="${1,,}"
  s="$(printf '%s' "$s" | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//')"
  printf '%s\n' "$s"
}

file_ext() {
  local base="${1##*/}"
  base="${base#.}"                 # a leading dot marks a hidden file, not an extension
  if [[ $base == *.* ]]; then
    printf '%s\n' "${base##*.}"
  else
    echo ""
  fi
}

join_by() {
  local sep="$1"
  shift
  local out="" first=1 item
  for item in "$@"; do
    if ((first)); then
      out="$item"
      first=0
    else
      out+="$sep$item"
    fi
  done
  printf '%s\n' "$out"
}

contains() {
  local needle="$1" item
  shift
  for item in "$@"; do
    [[ $item == "$needle" ]] && return 0
  done
  return 1
}
