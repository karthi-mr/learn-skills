# Runs inside the sandbox (copied in as .tracer.sh): the step-through visualizer for Bash.
# Sources the learner's script with a DEBUG trap that, before every command in their own files, writes the line, the
# call stack (FUNCNAME / BASH_SOURCE / BASH_LINENO), the size of the output so far and `declare -p` of every variable
# the script made. The server (trace_shell) turns that into the visualizer's steps.
# argv: MAX_STEPS MAIN_SCRIPT TRACE_FILE OUTPUT_FILE WORK_DIR
__viz_max=$1 __viz_main=$2 __viz_trace=$3 __viz_out=$4 __viz_work=$5
shift 5
exec 3>"$__viz_trace"
__viz_base=" $(compgen -v | tr '\n' ' ') "
__viz_n=0
__viz_step() {
  local __viz_src=$2
  case "$__viz_src" in
    "$__viz_main" | "$__viz_work"/*.sh) ;;
    /* | *..* | "") return 0 ;;
    *.sh) ;;
    *) return 0 ;;
  esac
  __viz_n=$((__viz_n + 1))
  if (( __viz_n > __viz_max )); then
    printf '@@STOP\n' >&3
    exit 0
  fi
  local __viz_size __viz_v
  __viz_size=$(stat -c %s "$__viz_out" 2>/dev/null || echo 0)
  printf '@@STEP\x1f%s\x1f%s\x1f%s\x1f%s\x1f%s\n' "$1" "$3" "$4" "$5" "$__viz_size" >&3
  for __viz_v in $(compgen -v); do
    [[ $__viz_base == *" $__viz_v "* || $__viz_v == __viz* || $__viz_v == BASH_* ]] && continue
    case "$__viz_v" in FUNCNAME | PIPESTATUS | LINENO | OPTARG | OPTIND | COMP_* | _) continue ;; esac
    declare -p "$__viz_v" >&3 2>/dev/null
  done
}
trap 'printf "@@END\x1f%s\n" "$?" >&3' EXIT
exec 1>"$__viz_out" 2>&1
set -T
trap '__viz_step "$LINENO" "${BASH_SOURCE[0]}" "${FUNCNAME[*]}" "${BASH_SOURCE[*]}" "${BASH_LINENO[*]}"' DEBUG
source "$__viz_main" "$@"
