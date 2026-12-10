#!/usr/bin/env bash
set -Eeuo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
source "$ROOT/scripts/proxmox/network.sh"
CTID=103
IP=''
NET_FAILURE=''
STATE=healthy
CHOICE=Exit
CUSTOM=192.168.1.2
DNS_SET=''
REBOOTED=0
TMP=$(mktemp -d)
trap 'rm -rf -- "$TMP"' EXIT
REBOOT_LOG="$TMP/reboots"
: > "$REBOOT_LOG"
sleep(){ :; }
menu(){ printf '%s' "$CHOICE"; }
ask(){ printf '%s' "$CUSTOM"; }
ipv4(){ [[ $1 =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; }
pct(){
  [[ $2 == "$CTID" ]] || return 99
  case "$1" in
    set) [[ $3 == --nameserver ]] || return 99; DNS_SET=$4 ;;
    reboot) [[ $(umask) == 0022 ]] || return 99; printf x >> "$REBOOT_LOG" ;;
    exec)
      shift 3
      case "$*" in
        'ip -4 -o addr show dev eth0 scope global') [[ $STATE != noip ]] && echo '2: eth0 inet 192.168.1.50/24 scope global eth0' ;;
        'ip -4 route show default') [[ $STATE != noroute ]] && echo 'default via 192.168.1.1 dev eth0' ;;
        'bash -c '*) local count; count=$(wc -c < "$REBOOT_LOG"); if ((count>REBOOTED)) || [[ $STATE == aptperm ]]; then STATE=healthy; fi; REBOOTED=$count ;;
        timeout*runuser*getent*) [[ $STATE != aptperm && $STATE != dns ]] ;;
        timeout*getent*) [[ $STATE != dns ]] ;;
        timeout*bash*) [[ $STATE != tcp ]] ;;
        *) : ;;
      esac ;;
    *) return 99 ;;
  esac
}
ensure_network
[[ $IP == 192.168.1.50 && -z $DNS_SET && $REBOOTED == 0 ]]
STATE=dns CHOICE=Cloudflare
ensure_network
[[ $DNS_SET == '1.1.1.1 1.0.0.1' && $REBOOTED == 1 && $IP == 192.168.1.50 ]]
STATE=dns CHOICE=Custom
ensure_network
[[ $DNS_SET == "$CUSTOM" && $REBOOTED == 2 ]]
STATE=aptperm CHOICE=Permissions
ensure_network
[[ $REBOOTED == 2 && $STATE == healthy ]]
for fault in noip noroute tcp dns aptperm; do
  STATE=$fault CHOICE=Exit
  if ensure_network; then echo "Unexpected success for $fault" >&2; exit 1; fi
  [[ $REBOOTED == 2 ]]
done
grep -Fq '(umask 022; pct create ' "$ROOT/install.sh"
grep -Fq '(umask 022; pct start ' "$ROOT/install.sh"
grep -Fxq 'umask 022' "$ROOT/setup.sh"
grep -Fq 'runuser -u _apt -- getent' "$ROOT/setup.sh"
grep -Fq 'runuser -u taskflow -- /opt/taskflow-node/bin/node --version' "$ROOT/setup.sh"
echo 'PASS: healthy network, DNS recovery, root-only DNS permissions recovery, scoped umask, and safe stop on network failures.'
