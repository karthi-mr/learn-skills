#!/usr/bin/env bash
# Module 5 — System Inspector (reference solution)

stop_process() {
  pkill -TERM -x "$1"
}

is_running() {
  if pgrep -x "$1" > /dev/null; then echo yes; else echo no; fi
}

parent_pid() {
  ps -o ppid= -p "$1" | tr -d ' '
}

mem_used_percent() {
  awk '/^MemTotal:/ { t = $2 } /^MemAvailable:/ { a = $2 } END { print int((t - a) * 100 / t) }' "$1"
}

load_status() {
  awk -v cores="$2" '{ print ($1 < cores) ? "OK" : "HIGH" }' "$1"
}

disk_usage_percent() {
  awk -v m="$2" 'NR > 1 && $6 == m { sub(/%/, "", $5); print $5 }' "$1"
}

biggest_entries() {
  du -sk "$1"/* | sort -rn | head -n "$2"
}

cron_every_minutes() {
  echo "*/$1 * * * * $2"
}

cron_daily() {
  echo "$2 $1 * * * $3"
}

upgradable_count() {
  grep -c 'upgradable from' "$1"
}
