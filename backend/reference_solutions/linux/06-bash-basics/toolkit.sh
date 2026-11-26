#!/usr/bin/env bash
# Module 7 — Bash CLI Toolkit (reference solution)
# Usage: toolkit.sh COMMAND [ARGS...]

usage() {
  echo "Usage: $0 {greet|count|reverse|classify|fizzbuzz|filetype|sum|grade|divide} [ARGS...]" >&2
}

die() {
  local code="$1"
  shift
  echo "error: $*" >&2
  exit "$code"
}

is_int() {
  [[ $1 =~ ^-?[0-9]+$ ]]
}

cmd_greet() {
  local name="$1" greeting="${2:-Hello}"
  echo "$greeting, $name!"
}

cmd_count() {
  echo "$#"
}

cmd_reverse() {
  local args=("$@") i
  for ((i = ${#args[@]} - 1; i >= 0; i--)); do
    echo "${args[i]}"
  done
}

cmd_classify() {
  is_int "${1:-}" || die 2 "'${1:-}' is not an integer"
  local n=$((10#${1#-}))
  [[ $1 == -* ]] && n=$((-n))
  if ((n < 0)); then
    echo negative
  elif ((n == 0)); then
    echo zero
  else
    echo positive
  fi
}

cmd_fizzbuzz() {
  local n="${1:-0}" i
  is_int "$n" || die 2 "'$n' is not an integer"
  for ((i = 1; i <= n; i++)); do
    if ((i % 15 == 0)); then
      echo FizzBuzz
    elif ((i % 3 == 0)); then
      echo Fizz
    elif ((i % 5 == 0)); then
      echo Buzz
    else
      echo "$i"
    fi
  done
}

cmd_filetype() {
  local p="$1"
  if [[ -L $p ]]; then
    echo symlink
  elif [[ -d $p ]]; then
    echo directory
  elif [[ -f $p ]]; then
    echo file
  else
    echo missing
  fi
}

cmd_sum() {
  local total=0 x
  for x in "$@"; do
    is_int "$x" || die 2 "'$x' is not an integer"
  done
  for x in "$@"; do
    if [[ $x == -* ]]; then
      total=$((total - 10#${x#-}))
    else
      total=$((total + 10#$x))
    fi
  done
  echo "$total"
}

cmd_grade() {
  local s="${1:-}"
  [[ $s =~ ^[0-9]+$ ]] && ((s <= 100)) || die 2 "score must be an integer from 0 to 100"
  if ((s >= 90)); then
    echo A
  elif ((s >= 80)); then
    echo B
  elif ((s >= 70)); then
    echo C
  elif ((s >= 60)); then
    echo D
  else
    echo F
  fi
}

cmd_divide() {
  local a="${1:-}" b="${2:-}"
  is_int "$a" && is_int "$b" || die 2 "usage: divide A B (integers)"
  ((b != 0)) || die 3 "division by zero"
  awk -v a="$a" -v b="$b" 'BEGIN { printf "%.2f\n", a / b }'
}

main() {
  if (($# == 0)); then
    usage
    exit 1
  fi
  local cmd="$1"
  shift
  case "$cmd" in
    greet) cmd_greet "$@" ;;
    count) cmd_count "$@" ;;
    reverse) cmd_reverse "$@" ;;
    classify) cmd_classify "$@" ;;
    fizzbuzz) cmd_fizzbuzz "$@" ;;
    filetype) cmd_filetype "$@" ;;
    sum) cmd_sum "$@" ;;
    grade) cmd_grade "$@" ;;
    divide) cmd_divide "$@" ;;
    *)
      usage
      exit 1
      ;;
  esac
}

main "$@"
