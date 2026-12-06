# shellcheck shell=bash
# Reading memory, load and disk usage — sourced by the entry script.

memory_percent() {   # memory_percent MEMINFO -> used percent (nothing if it can't be parsed)
  awk '/^MemTotal:/ { t = $2 } /^MemAvailable:/ { a = $2 } END { if (t > 0) print int((t - a) * 100 / t) }' "$1"
}

cpu_cores() {   # cpu_cores CPUINFO -> number of processors
  grep -c '^processor' "$1" || true
}

load_percent() {   # load_percent LOADAVG CORES -> 1-minute load as a percent of the cores
  awk -v c="$2" '{ print int($1 * 100 / c) }' "$1"
}

busiest_disk() {   # busiest_disk DF_OUTPUT -> "PERCENT MOUNT" of the fullest filesystem
  printf '%s\n' "$1" | awk 'NR > 1 && $5 ~ /%$/ { v = $5; sub(/%/, "", v); if (v + 0 >= max) { max = v + 0; m = $6 } } END { if (m != "") print max, m }'
}
