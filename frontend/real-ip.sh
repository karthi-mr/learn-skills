#!/bin/sh
# Runs when the frontend container starts (nginx's /docker-entrypoint.d). With an HTTPS proxy in front (Caddy, Traefik,
# a load balancer), nginx sees only the proxy's address — every visitor would share one IP, and the per-IP sign-in and
# sign-up limits would lock everyone out together. TRUSTED_PROXIES lists the proxy's addresses (IPs or ranges,
# separated by spaces or commas); from those, nginx takes the visitor's address from X-Forwarded-For. Anyone else's
# X-Forwarded-For is ignored, so visitors can't pick their own address. Empty (the default): no proxy is trusted.
set -eu
out=/etc/nginx/real-ip.conf
: > "$out"
trusted=""
for p in $(printf '%s' "${TRUSTED_PROXIES:-}" | tr ',' ' '); do
  case "$p" in
    *[!0-9a-fA-F.:/]*) echo "real-ip: ignoring '$p' (not an IP address or range)" >&2; continue ;;
  esac
  echo "set_real_ip_from $p;" >> "$out"
  trusted="$trusted $p"
done
if [ -n "$trusted" ]; then
  printf 'real_ip_header X-Forwarded-For;\nreal_ip_recursive on;\n' >> "$out"
  echo "real-ip: visitor addresses come from X-Forwarded-For when sent by:$trusted"
fi
