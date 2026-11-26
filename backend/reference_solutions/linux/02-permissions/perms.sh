#!/usr/bin/env bash
# Module 3 — Permission Auditor (reference solution)

make_private() {
  chmod 600 "$1"
}

make_executable() {
  chmod u+x "$1"
}

octal_perms() {
  stat -c %a "$1"
}

symbolic_to_octal() {
  local bits
  bits=$(echo "$1" | tr 'rwx-' '1110')
  echo "$((2#${bits:0:3}))$((2#${bits:3:3}))$((2#${bits:6:3}))"
}

octal_to_symbolic() {
  local tmp
  tmp=$(mktemp)
  chmod "$1" "$tmp"
  stat -c %A "$tmp" | cut -c2-
  rm -f "$tmp"
}

default_file_perms() {
  printf '%03o\n' $(( 0666 & ~0$1 ))
}

world_writable() {
  find "$1" -type f -perm -o+w
}

find_suid() {
  find "$1" -type f -perm -4000
}

users_with_shell() {
  awk -F: -v shell="$2" '$7 == shell { print $1 }' "$1"
}

group_members() {
  grep "^$2:" "$1" | cut -d: -f4 | tr ',' '\n' | grep -v '^$'
}
