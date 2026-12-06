# shellcheck shell=bash
# Text commands: greet, count, reverse — sourced by the entry script.

cmd_greet() {
  local name="$1" greeting="${2:-Hello}"
  echo "$greeting, $name!"
}

cmd_count() {
  echo "$#"
}

cmd_reverse() {
  local args=("$@") i
  for ((i = ${#args[@]} - 1; i >= 0; i--)); do
    echo "${args[i]}"
  done
}
