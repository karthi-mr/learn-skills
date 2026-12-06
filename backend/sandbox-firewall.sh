#!/bin/sh
# Runs as root at container start, before the API server drops its privileges.
# Learner code runs as the sandbox users (SANDBOX_UID … SANDBOX_UID+SANDBOX_UID_POOL); these rules stop it from opening
# any network connection — to the database, other containers or the internet — and from using Docker's DNS.
# Loopback stays open (some lessons start a local server and talk to it), except the API server's own port: learner
# code calling the API directly could claim any client address and get round the per-address rate limits.
# Needs the NET_ADMIN capability (docker-compose.yml adds it). The API server can't change the rules:
# its bounding set keeps only setuid/setgid. The startup self-check verifies the result.
set -u
base="${SANDBOX_UID:-}"
if [ -n "$base" ] && [ "$(id -u)" = "0" ]; then
  uid="$base-$((base + ${SANDBOX_UID_POOL:-0}))"
  ok=1
  for ipt in iptables ip6tables; do
    "$ipt" -w -A OUTPUT -m owner --uid-owner "$uid" -o lo -p tcp --dport "${API_PORT:-8000}" -j REJECT --reject-with tcp-reset 2>/dev/null || ok=0
    "$ipt" -w -A OUTPUT -m owner --uid-owner "$uid" -o lo -p udp --dport 53 -j REJECT 2>/dev/null || ok=0
    "$ipt" -w -A OUTPUT -m owner --uid-owner "$uid" -o lo -p tcp --dport 53 -j REJECT 2>/dev/null || ok=0
    "$ipt" -w -A OUTPUT -m owner --uid-owner "$uid" -o lo -j ACCEPT 2>/dev/null || ok=0
    "$ipt" -w -A OUTPUT -m owner --uid-owner "$uid" -p tcp -j REJECT --reject-with tcp-reset 2>/dev/null || ok=0   # fast "connection refused"
    "$ipt" -w -A OUTPUT -m owner --uid-owner "$uid" -j DROP 2>/dev/null || ok=0                                       # UDP etc.: sending fails with EPERM
  done
  iptables -w -t nat -S 2>/dev/null | grep -q 'DOCKER_OUTPUT' && \
    iptables -w -t nat -I OUTPUT 1 -m owner --uid-owner "$uid" -d 127.0.0.11 -j RETURN 2>/dev/null   # skip Docker's DNS redirect
  [ "$ok" = 1 ] && echo "sandbox firewall: learner code (uid $uid) has no network access" \
    || echo "sandbox firewall: could not add rules (is NET_ADMIN granted?) — learner code may reach the network" >&2
fi
exec "$@"
