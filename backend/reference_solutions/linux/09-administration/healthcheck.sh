#!/usr/bin/env bash
# Module 10 — Server Health Check (reference solution)
set -euo pipefail

readonly PROG="${0##*/}"
readonly OK=0 WARNING=1 CRITICAL=2 UNKNOWN=3
readonly NAMES=(OK WARNING CRITICAL UNKNOWN)

usage() {
  cat <<USAGE
Usage: $PROG [-h] [-w WARN] [-c CRIT] [-r ROOT] [-d DF_FILE] [-j]
  -w WARN     warning threshold in percent (default 80)
  -c CRIT     critical threshold in percent (default 90)
  -r ROOT     read ROOT/proc/{meminfo,loadavg,cpuinfo} (default /)
  -d DF_FILE  read 'df -P' output from a file instead of running df
  -j          JSON output
  -h          this help
Exit codes: 0 OK, 1 WARNING, 2 CRITICAL, 3 UNKNOWN
USAGE
}

unknown() {
  echo "$PROG: $*" >&2
  if ((${json:-0})); then
    printf '{"status":"UNKNOWN","error":"%s"}\n' "${*//\"/\'}"
  else
    echo "OVERALL UNKNOWN"
  fi
  exit "$UNKNOWN"
}

usage_error() {
  echo "$PROG: $*" >&2
  usage >&2
  exit "$UNKNOWN"
}

is_percent() { [[ $1 =~ ^[0-9]+$ ]] && (($1 >= 1 && $1 <= 100)); }

classify() {   # classify VALUE -> prints status code
  if (($1 >= crit)); then
    echo "$CRITICAL"
  elif (($1 >= warn)); then
    echo "$WARNING"
  else
    echo "$OK"
  fi
}

main() {
  warn=80 crit=90 json=0
  local root="/" df_file="" opt
  while getopts ":hw:c:r:d:j" opt; do
    case "$opt" in
      h) usage; exit 0 ;;
      w) warn="$OPTARG" ;;
      c) crit="$OPTARG" ;;
      r) root="${OPTARG%/}" ;;
      d) df_file="$OPTARG" ;;
      j) json=1 ;;
      :) usage_error "option -$OPTARG requires a value" ;;
      \?) usage_error "unknown option -$OPTARG" ;;
    esac
  done
  shift $((OPTIND - 1))
  (($# == 0)) || usage_error "unexpected arguments: $*"
  is_percent "$warn" || usage_error "WARN must be an integer 1-100"
  is_percent "$crit" || usage_error "CRIT must be an integer 1-100"
  ((warn < crit)) || usage_error "WARN must be lower than CRIT"

  local meminfo="$root/proc/meminfo" loadavg="$root/proc/loadavg" cpuinfo="$root/proc/cpuinfo"
  local f
  for f in "$meminfo" "$loadavg" "$cpuinfo"; do
    [[ -r $f ]] || unknown "cannot read $f"
  done

  local df_out
  if [[ -n $df_file ]]; then
    [[ -r $df_file ]] || unknown "cannot read $df_file"
    df_out="$(cat "$df_file")"
  else
    df_out="$(df -P 2>/dev/null)" || unknown "df failed"
  fi

  local mem cores load disk_line disk mount
  mem="$(awk '/^MemTotal:/ { t = $2 } /^MemAvailable:/ { a = $2 } END { if (t > 0) print int((t - a) * 100 / t) }' "$meminfo")"
  cores="$(grep -c '^processor' "$cpuinfo" || true)"
  [[ -n $mem && $cores -gt 0 ]] || unknown "could not parse memory or CPU information"
  load="$(awk -v c="$cores" '{ print int($1 * 100 / c) }' "$loadavg")"
  disk_line="$(printf '%s\n' "$df_out" | awk 'NR > 1 && $5 ~ /%$/ { v = $5; sub(/%/, "", v); if (v + 0 >= max) { max = v + 0; m = $6 } } END { if (m != "") print max, m }')"
  [[ -n $disk_line ]] || unknown "could not parse df output"
  disk="${disk_line%% *}"
  mount="${disk_line#* }"

  local s_mem s_load s_disk overall
  s_mem="$(classify "$mem")"
  s_load="$(classify "$load")"
  s_disk="$(classify "$disk")"
  overall=$s_mem
  ((s_load > overall)) && overall=$s_load
  ((s_disk > overall)) && overall=$s_disk

  if ((json)); then
    printf '{"status":"%s","checks":{"memory":{"status":"%s","value":%d},"load":{"status":"%s","value":%d,"cores":%d},"disk":{"status":"%s","value":%d,"mount":"%s"}}}\n' \
      "${NAMES[overall]}" "${NAMES[s_mem]}" "$mem" "${NAMES[s_load]}" "$load" "$cores" "${NAMES[s_disk]}" "$disk" "$mount"
  else
    echo "MEMORY ${NAMES[s_mem]} - ${mem}% used"
    echo "LOAD ${NAMES[s_load]} - ${load}% of ${cores} cores"
    echo "DISK ${NAMES[s_disk]} - ${disk}% used on ${mount}"
    echo "OVERALL ${NAMES[overall]}"
  fi
  exit "$overall"
}

main "$@"
