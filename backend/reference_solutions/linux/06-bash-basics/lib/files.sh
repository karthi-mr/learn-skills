# shellcheck shell=bash
# File commands: filetype — sourced by the entry script.

cmd_filetype() {
  local p="$1"
  if [[ -L $p ]]; then
    echo symlink
  elif [[ -d $p ]]; then
    echo directory
  elif [[ -f $p ]]; then
    echo file
  else
    echo missing
  fi
}
