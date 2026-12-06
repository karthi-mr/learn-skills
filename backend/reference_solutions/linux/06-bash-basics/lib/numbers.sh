# shellcheck shell=bash
# Number commands: classify, fizzbuzz, sum, grade, divide — sourced by the entry script.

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
