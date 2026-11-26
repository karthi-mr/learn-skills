#!/usr/bin/env bash
# Module 1 — Shell Explorer (reference solution)

list_all() {
  ls -A1 "$1"
}

count_entries() {
  ls -A "$1" | wc -l
}

abs_path() {
  realpath "$1"
}

parent_dir() {
  dirname "$1"
}

file_name() {
  basename "$@"
}

newest() {
  ls -1t "$1" | head -n 1
}

largest() {
  ls -1S "$1" | head -n 1
}

hidden_only() {
  ls -A1 "$1" | grep '^\.'
}

command_kind() {
  type -t "$1"
}

matching() {
  (cd "$1" && ls -1d $2 2>/dev/null)
}
