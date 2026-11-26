#!/usr/bin/env bash
# Module 4 — Log Analyzer (reference solution)

count_matching() {
  grep -cE -- "$2" "$1"
}

top_ips() {
  awk '{ print $1 }' "$1" | sort | uniq -c | sort -rn | head -n "$2"
}

status_counts() {
  awk '{ c[$9]++ } END { for (s in c) print s, c[s] }' "$1" | sort -n
}

split_by_status() {
  awk -v dir="$2" '{ print > (dir "/" substr($9, 1, 1) "xx.log") }' "$1"
}

unique_paths() {
  awk '{ print $7 }' "$1" | sort -u
}

total_bytes() {
  awk '$10 != "-" { sum += $10 } END { print sum + 0 }' "$1"
}

replace_ip() {
  local old=${2//./\\.}
  sed -E "s/\\b${old}\\b/$3/g" "$1"
}

requests_per_hour() {
  awk -F: '{ print $2 }' "$1" | sort | uniq -c | awk '{ print $2, $1 }'
}

slowest() {
  awk '{ print $7, $NF }' "$1" | sort -k2,2 -rn | head -n "$2"
}

files_containing() {
  find "$1" -type f -print0 | xargs -0 grep -lF -- "$2" | sort
}
