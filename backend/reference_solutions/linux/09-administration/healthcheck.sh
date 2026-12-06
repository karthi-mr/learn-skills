#!/usr/bin/env bash
# shellcheck source-path=SCRIPTDIR  # lets `shellcheck -x` find lib/
# Module 10 — Server Health Check (reference solution)
set -euo pipefail

readonly PROG="${0##*/}"
readonly OK=0 WARNING=1 CRITICAL=2 UNKNOWN=3
readonly NAMES=(OK WARNING CRITICAL UNKNOWN)

# The code lives in lib/, by what it does:
#   lib/cli.sh      Usage and errors
#   lib/metrics.sh  Reading memory, load and disk usage
#   lib/report.sh   Statuses and the text / JSON report
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/cli.sh
source "$here/lib/cli.sh"
# shellcheck source=lib/metrics.sh
source "$here/lib/metrics.sh"
# shellcheck source=lib/report.sh
source "$here/lib/report.sh"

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
  mem="$(memory_percent "$meminfo")"
  cores="$(cpu_cores "$cpuinfo")"
  [[ -n $mem && $cores -gt 0 ]] || unknown "could not parse memory or CPU information"
  load="$(load_percent "$loadavg" "$cores")"
  disk_line="$(busiest_disk "$df_out")"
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

  print_report "$overall" "$s_mem" "$mem" "$s_load" "$load" "$cores" "$s_disk" "$disk" "$mount"
  exit "$overall"
}

main "$@"
