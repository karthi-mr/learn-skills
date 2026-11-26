#!/usr/bin/env bash
# Module 8 — Shell Utility Library (reference solution). Source me.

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

word_freq() {
  local -A counts=()
  local w
  while IFS= read -r w; do
    [[ -n $w ]] || continue
    counts[$w]=$(( ${counts[$w]:-0} + 1 ))
  done < <(grep -oE '[[:alpha:]]+' "$1" | tr '[:upper:]' '[:lower:]')
  for w in "${!counts[@]}"; do
    printf '%s %s\n' "${counts[$w]}" "$w"
  done | sort -k1,1nr -k2,2
}

config_get() {
  local file="$1" want="$2" line key value
  while IFS= read -r line || [[ -n $line ]]; do
    [[ $line =~ ^[[:space:]]*(#|$) ]] && continue
    [[ $line == *=* ]] || continue
    key="$(trim "${line%%=*}")"
    value="$(trim "${line#*=}")"
    if [[ $key == "$want" ]]; then
      printf '%s\n' "$value"
      return 0
    fi
  done < "$file"
  return 1
}

retry() {
  local tries="$1" i status=0
  shift
  for ((i = 1; i <= tries; i++)); do
    "$@" && return 0 || status=$?
  done
  return "$status"
}

atomic_write() {
  local target="$1" tmp
  tmp="$(mktemp "$(dirname "$target")/.atomic.XXXXXX")" || return 1
  if cat > "$tmp"; then
    mv -f "$tmp" "$target"
  else
    rm -f "$tmp"
    return 1
  fi
}

require_vars() {
  local name missing=0
  for name in "$@"; do
    if [[ -z ${!name:-} ]]; then
      echo "missing: $name" >&2
      missing=1
    fi
  done
  return "$missing"
}
