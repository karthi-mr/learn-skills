# shellcheck shell=bash
# Usage and errors — sourced by the entry script.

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
