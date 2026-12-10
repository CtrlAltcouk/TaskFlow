#!/usr/bin/env bash
# Functions sourced by install.sh after the new container has been created.
# Never change the host's networking or DNS; only the newly created CT.
repair_guest_permissions(){
  # Only standard public resolver paths in the newly created Debian guest.
  pct exec "$CTID" -- bash -c '
    set -e
    chmod 755 / /etc
    for file in /etc/resolv.conf /etc/hosts /etc/nsswitch.conf; do
      if [ -f "$file" ] && [ ! -L "$file" ]; then chmod 644 "$file"; fi
    done
  '
}
network_probe(){
  IP=$(pct exec "$CTID" -- ip -4 -o addr show dev eth0 scope global 2>/dev/null | awk 'NR==1 {split($4,a,"/");print a[1]}' || true)
  [[ -n $IP ]] || { NET_FAILURE='No IPv4 address on eth0'; return 1; }
  if ! pct exec "$CTID" -- ip -4 route show default 2>/dev/null | grep -q '^default '; then NET_FAILURE='No IPv4 default route'; return 1; fi
  local host port
  for host in deb.debian.org security.debian.org nodejs.org; do
    if ! pct exec "$CTID" -- timeout 5 getent ahostsv4 "$host" >/dev/null 2>&1; then NET_FAILURE="DNS lookup failed: $host"; return 1; fi
  done
  for host in deb.debian.org security.debian.org; do
    if ! pct exec "$CTID" -- timeout 5 runuser -u _apt -- getent ahostsv4 "$host" >/dev/null 2>&1; then NET_FAILURE="APT sandbox DNS failed: $host (root DNS works)"; return 1; fi
  done
  for host in deb.debian.org security.debian.org nodejs.org; do
    port=80; [[ $host != nodejs.org ]] || port=443
    if ! pct exec "$CTID" -- timeout 8 bash -c 'exec 3<>"/dev/tcp/$1/$2"' bash "$host" "$port" >/dev/null 2>&1; then NET_FAILURE="TCP connection failed: $host:$port"; return 1; fi
  done
  NET_FAILURE=''
}
wait_network(){
  local attempt
  for ((attempt=1; attempt<=$1; attempt++)); do
    if network_probe; then return 0; fi
    printf '  Network check %s/%s: %s\n' "$attempt" "$1" "$NET_FAILURE" >&2
    if (( attempt<$1 )); then sleep 3; fi
  done
  return 1
}
network_diagnostics(){
  printf '\nContainer %s: %s\n' "$CTID" "$NET_FAILURE" >&2
  pct exec "$CTID" -- ip -4 addr show dev eth0 >&2 || true
  pct exec "$CTID" -- ip -4 route >&2 || true
  pct exec "$CTID" -- cat /etc/resolv.conf >&2 || true
  pct exec "$CTID" -- stat -Lc '%a %U:%G %n' / /etc /etc/resolv.conf /etc/nsswitch.conf >&2 || true
}
ensure_network(){
  local selection dns round
  # First honour the site's existing DNS and DHCP configuration.
  if wait_network 12; then return 0; fi
  for ((round=1; round<=3; round++)); do
    network_diagnostics
    if [[ $NET_FAILURE == DNS* ]]; then
      selection=$(menu 'DNS failed. Choose recovery for this new container only.' Retry 'Retry current DNS' Cloudflare 'Use public DNS 1.1.1.1 and 1.0.0.1' Custom 'Enter your own LAN DNS IPv4' Exit 'Stop; retain container') || return 1
    elif [[ $NET_FAILURE == 'APT sandbox DNS'* ]]; then
      selection=$(menu 'APT user cannot resolve DNS. Root DNS works.' Permissions 'Restore standard guest DNS file permissions and retry' Retry 'Retry without changes' Exit 'Stop; retain container') || return 1
    else
      selection=$(menu 'Network not ready. Check gateway, bridge, firewall or internet access.' Retry 'Retry after correcting network' Exit 'Stop; retain container') || return 1
    fi
    case "$selection" in
      Retry) ;;
      Permissions) repair_guest_permissions || return 1 ;;
      Cloudflare|Custom)
        if [[ $selection == Cloudflare ]]; then
          dns='1.1.1.1 1.0.0.1'
        else
          dns=$(ask 'Reachable DNS server IPv4 (router, Pi-hole or other resolver)' '') || return 1
          if ! ipv4 "$dns" || [[ $dns == 127.* || $dns == 0.0.0.0 ]]; then printf 'Invalid or loopback DNS address.\n' >&2; continue; fi
        fi
        printf 'Setting DNS on container %s only: %s\n' "$CTID" "$dns"
        pct set "$CTID" --nameserver "$dns" || return 1
        (umask 022; pct reboot "$CTID") || return 1
        repair_guest_permissions || return 1 ;;
      Exit|*) return 1 ;;
    esac
    if wait_network 12; then return 0; fi
  done
  network_diagnostics
  return 1
}
