#!/usr/bin/env bash
# Module 2 — File Wrangler (reference solution)

make_tree() {
  mkdir -p "$1"/{src,tests,docs} && touch "$1/src/main.sh"
}

backup_file() {
  cp -p "$1" "$1.bak"
}

line_count() {
  wc -l < "$1"
}

lines_between() {
  head -n "$3" "$1" | tail -n +"$2"
}

make_symlink() {
  ln -sfn "$1" "$2"
}

link_count() {
  stat -c %h "$1"
}

find_large() {
  find "$1" -type f -size +"$2"k
}

find_recent() {
  find "$1" -type f -mtime -"$2"
}

delete_by_ext() {
  find "$1" -type f -name "*.$2" -delete
}

archive_dir() {
  tar -czf "$2" -C "$(dirname "$1")" "$(basename "$1")"
}
