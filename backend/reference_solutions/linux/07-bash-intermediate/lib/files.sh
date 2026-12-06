# shellcheck shell=bash
# File helpers — sourced by the entry script.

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
