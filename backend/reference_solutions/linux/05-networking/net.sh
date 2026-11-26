#!/usr/bin/env bash
# Module 6 — Network Toolkit (reference solution)

valid_ipv4() {
  echo "$1" | awk -F. '
    NF != 4 { print "no"; exit }
    {
      for (i = 1; i <= 4; i++)
        if ($i !~ /^[0-9]+$/ || length($i) > 3 || $i + 0 > 255) { print "no"; exit }
      print "yes"
    }'
}

extract_ips() {
  grep -oE '\b([0-9]{1,3}\.){3}[0-9]{1,3}\b' "$1" | sort -u
}

cidr_hosts() {
  case "$1" in
    32) echo 1 ;;
    31) echo 2 ;;
    *) echo $(( 2 ** (32 - $1) - 2 )) ;;
  esac
}

port_open() {
  if timeout 2 bash -c "echo > /dev/tcp/$1/$2" 2>/dev/null; then echo open; else echo closed; fi
}

http_status() {
  curl -s -o /dev/null -w '%{http_code}' "$1"
}

json_get() {
  jq -r "$2" "$1"
}

hosts_lookup() {
  awk -v host="$2" '{ sub(/#.*/, "") } NF { for (i = 2; i <= NF; i++) if ($i == host) { print $1; exit } }' "$1"
}

make_ssh_key() {
  ssh-keygen -t ed25519 -N '' -C "$2" -f "$1" -q
}

mirror_dir() {
  rsync -a --delete "$1"/ "$2"/
}

listening_ports() {
  awk '{ n = split($4, parts, ":"); print parts[n] }' "$1" | sort -nu
}
