# shellcheck shell=bash
# Statuses and the text / JSON report — sourced by the entry script.

classify() {   # classify VALUE -> prints status code
  if (($1 >= crit)); then
    echo "$CRITICAL"
  elif (($1 >= warn)); then
    echo "$WARNING"
  else
    echo "$OK"
  fi
}

print_report() {   # print_report OVERALL S_MEM MEM S_LOAD LOAD CORES S_DISK DISK MOUNT
  if ((json)); then
    printf '{"status":"%s","checks":{"memory":{"status":"%s","value":%d},"load":{"status":"%s","value":%d,"cores":%d},"disk":{"status":"%s","value":%d,"mount":"%s"}}}\n' \
      "${NAMES[$1]}" "${NAMES[$2]}" "$3" "${NAMES[$4]}" "$5" "$6" "${NAMES[$7]}" "$8" "$9"
  else
    echo "MEMORY ${NAMES[$2]} - ${3}% used"
    echo "LOAD ${NAMES[$4]} - ${5}% of ${6} cores"
    echo "DISK ${NAMES[$7]} - ${8}% used on ${9}"
    echo "OVERALL ${NAMES[$1]}"
  fi
}
