#!/usr/bin/env bash
# TaskFlow Proxmox helper: standalone, no external helper libraries.
set -Eeuo pipefail
umask 077
die(){ printf 'TaskFlow: %s\n' "$*" >&2; exit 1; }
cancel(){ printf 'Cancelled. Nothing installed or updated.\n' >&2; exit 0; }
step(){ printf '\n[TaskFlow] %s\n' "$*"; }
[[ $EUID -eq 0 ]] || die 'Run as root on the Proxmox host.'
for cmd in pct pveam pvesm pvesh ip; do command -v "$cmd" >/dev/null || die 'Proxmox host required.'; done
SRC=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ -f "$SRC/setup.sh" && -f "$SRC/server/index.js" && -f "$SRC/update.sh" ]] || die 'Complete reviewed TaskFlow checkout required.'
DRY=0
if [[ ${1:-} == --dry-run ]]; then DRY=1; shift; fi
if [[ ${1:-} == --help || ${1:-} == -h ]]; then
  echo 'Usage: bash install.sh [--dry-run] [CTID [storage] [bridge] [template-storage]]'
  echo 'No arguments opens Default / Advanced / Update / Exit.'
  exit 0
fi
UI=plain
if [[ ${TASKFLOW_PLAIN_MENU:-0} != 1 && -t 0 && -t 2 ]] && command -v whiptail >/dev/null; then UI=whiptail; fi
menu(){
  local prompt=$1; shift
  if [[ $UI == whiptail ]]; then whiptail --title 'CtrlAlt | TaskFlow' --menu "$prompt" 19 76 10 "$@" 3>&1 1>&2 2>&3; return; fi
  local keys=() n=1 answer
  printf '\n%s\n' "$prompt" >&2
  while (( $# )); do keys+=("$1"); printf ' %d) %s - %s\n' "$n" "$1" "$2" >&2; shift 2; ((n+=1)); done
  read -r -p 'Choose (number, q to cancel): ' answer || return 1
  [[ $answer =~ ^[1-9][0-9]{0,3}$ ]] && (( answer<= ${#keys[@]} )) || return 1
  printf '%s' "${keys[answer-1]}"
}
ask(){
  local label=$1 default=$2 value
  if [[ $UI == whiptail ]]; then whiptail --title 'CtrlAlt | TaskFlow' --inputbox "$label" 10 72 "$default" 3>&1 1>&2 2>&3; return; fi
  read -r -p "$label [$default]: " value || return 1
  printf '%s' "${value:-$default}"
}
approve(){
  local description=$1 answer
  if [[ $UI == whiptail ]]; then whiptail --title 'Review TaskFlow installation' --defaultno --yesno "$description" 21 78; return; fi
  printf '%s\n' "$description"
  read -r -p 'Type INSTALL to continue: ' answer && [[ $answer == INSTALL ]]
}
next_id(){ pvesh get /cluster/nextid --output-format json | tr -d '"[:space:]'; }
number(){ [[ $1 =~ ^[1-9][0-9]{0,8}$ ]] && (( $1 >= $2 && $1 <= $3 )); }
active_storage(){ pvesm status --content "$1" | awk 'NR>1 && $3=="active" {print $1}'; }
choose_default(){ local pref=$1; shift; local x; for x in "$@"; do if [[ $x == "$pref" ]]; then printf '%s' "$x"; return; fi; done; printf '%s' "$1"; }
choose_item(){
  local prompt=$1; shift; local args=() x
  for x in "$@"; do args+=("$x" 'Available on this node'); done
  menu "$prompt" "${args[@]}"
}
contains(){ local want=$1 x; shift; for x in "$@"; do [[ $x != "$want" ]] || return 0; done; return 1; }
ipv4(){ local a b c d; [[ $1 =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1; for a in "${BASH_REMATCH[@]:1}"; do [[ $a == 0 || $a != 0* ]] && (( 10#$a <= 255 )) || return 1; done; }
cidr(){ local addr=${1%/*} bits=${1##*/}; [[ $1 == */* && $bits =~ ^([1-9]|[12][0-9]|3[0-2])$ ]] && ipv4 "$addr"; }
CORES=2 RAM=2048 DISK=8 SWAP=512 HOST=taskflow NET=dhcp GW='' ONBOOT=1 PORT=${TASKFLOW_PORT:-3000}
printf '\n\033[1;97mTask\033[38;2;247;164;162mFlow\033[0m  |  CtrlAlt Proxmox Helper\n\n' >&2
if (( $# )); then MODE=Legacy; (( $#<=4 )) || die 'Too many arguments.'; else
  MODE=$(menu 'What would you like to do?' Default 'Install with recommended settings' Advanced 'Customise the new LXC' Update 'Update an existing TaskFlow LXC' Exit 'Cancel') || cancel
fi
case "$MODE" in
  Exit) cancel ;;
  Update)
    echo 'Choose a running TaskFlow container on this node. Review the source checkout before updating.'
    pct list
    CTID=$(ask 'Existing TaskFlow container ID' '') || cancel
    number "$CTID" 100 999999999 || die 'Invalid container ID.'
    pct exec "$CTID" -- test -f /etc/systemd/system/taskflow.service || die 'TaskFlow service not found in that container.'
    if (( DRY )); then echo "DRY RUN: update CT $CTID; no changes made."; exit 0; fi
    exec bash "$SRC/update.sh" "$CTID" ;;
  Default|Advanced|Legacy) ;;
  *) die 'Invalid selection.' ;;
esac
[[ $(uname -m) == x86_64 ]] || die 'This installer supports x86-64 only.'
mapfile -t ROOT_STORES < <(active_storage rootdir)
mapfile -t TEMPLATE_STORES < <(active_storage vztmpl)
mapfile -t BRIDGES < <(ip -o link show type bridge | awk -F': ' '{print $2}' | cut -d@ -f1)
(( ${#ROOT_STORES[@]} && ${#TEMPLATE_STORES[@]} && ${#BRIDGES[@]} )) || die 'No active container storage, template storage or Linux bridge found.'
STORAGE=$(choose_default local-lvm "${ROOT_STORES[@]}")
TEMPLATE_STORAGE=$(choose_default local "${TEMPLATE_STORES[@]}")
BRIDGE=$(choose_default vmbr0 "${BRIDGES[@]}")
CTID=$(next_id)
case "$MODE" in
 Legacy) CTID=$1; STORAGE=${2:-local-lvm}; BRIDGE=${3:-vmbr0}; TEMPLATE_STORAGE=${4:-local} ;;
 Advanced)
   CTID=$(ask 'Container ID' "$CTID") || cancel
   HOST=$(ask 'Hostname' "$HOST") || cancel
   CORES=$(ask 'CPU cores' "$CORES") || cancel
   RAM=$(ask 'RAM (MiB)' "$RAM") || cancel
   DISK=$(ask 'Root disk (GiB)' "$DISK") || cancel
   SWAP=$(ask 'Swap (MiB, 0 disables)' "$SWAP") || cancel
   STORAGE=$(choose_item 'Container disk storage' "${ROOT_STORES[@]}") || cancel
   TEMPLATE_STORAGE=$(choose_item 'Debian template storage' "${TEMPLATE_STORES[@]}") || cancel
   BRIDGE=$(choose_item 'Trusted LAN network bridge' "${BRIDGES[@]}") || cancel
   NETMODE=$(menu 'IPv4 configuration' DHCP 'Obtain IPv4 automatically' Static 'Specify IPv4 and gateway') || cancel
   if [[ $NETMODE == Static ]]; then NET=$(ask 'IPv4 address with CIDR (e.g. 192.168.1.50/24)' '') || cancel; GW=$(ask 'IPv4 gateway' '') || cancel; cidr "$NET" && ipv4 "$GW" || die 'Invalid static IPv4 or gateway.'; fi
   PORT=$(ask 'HTTP port' "$PORT") || cancel
   ONBOOT=$(menu 'Start with Proxmox host?' 1 Yes 0 No) || cancel ;;
esac
number "$CTID" 100 999999999 || die 'Invalid container ID.'
number "$CORES" 1 128 && number "$RAM" 512 1048576 && number "$DISK" 4 1048576 || die 'Invalid CPU, RAM or disk size.'
[[ $SWAP == 0 ]] || number "$SWAP" 1 1048576 || die 'Invalid swap size.'
number "$PORT" 1 65535 || die 'Invalid port.'
[[ $PORT == 80 ]] || number "$PORT" 1024 65535 || die 'Use port 80 or 1024–65535.'
[[ $HOST =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$ ]] || die 'Invalid hostname.'
[[ $ONBOOT == 0 || $ONBOOT == 1 ]] || die 'Invalid boot setting.'
contains "$STORAGE" "${ROOT_STORES[@]}" && contains "$TEMPLATE_STORAGE" "${TEMPLATE_STORES[@]}" && contains "$BRIDGE" "${BRIDGES[@]}" || die 'Selected storage or bridge is unavailable.'
pvesh get /cluster/nextid --vmid "$CTID" >/dev/null || die 'Container/VM ID is already used.'
DESCRIPTION="Mode: $MODE
Container: $CTID ($HOST), unprivileged Debian 12
CPU: $CORES | RAM: $RAM MiB | Swap: $SWAP MiB | Disk: $DISK GiB
Storage: $STORAGE | Templates: $TEMPLATE_STORAGE
Network: $BRIDGE | IPv4: $NET ${GW:+gateway $GW}
HTTP port: $PORT | Start on boot: $ONBOOT

No login. Only use a trusted LAN/VPN. Never expose to the internet."
if (( DRY )); then printf '%s\nDRY RUN: no changes made.\n' "$DESCRIPTION"; exit 0; fi
approve "$DESCRIPTION" || cancel
step '1/5 Preparing Debian template'
pveam update
TEMPLATE=$(pveam available --section system | awk '$2 ~ /^debian-12-standard_.*amd64.tar/ {print $2}' | sort -V | tail -1)
[[ -n $TEMPLATE ]] || die 'Debian 12 AMD64 template unavailable.'
if ! pveam list "$TEMPLATE_STORAGE" | awk '{print $1}' | grep -Fx "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" >/dev/null; then pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"; fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tar -C "$SRC" -czf "$TMP/taskflow.tar.gz" public server tests package.json setup.sh backup.sh
NET0="name=eth0,bridge=$BRIDGE,ip=$NET"
if [[ -n $GW ]]; then NET0+=",gw=$GW"; fi
step '2/5 Creating unprivileged LXC'
# Use Debian's normal permissions when extracting the template.
(umask 022; pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" --hostname "$HOST" --unprivileged 1 --cores "$CORES" --memory "$RAM" --swap "$SWAP" --rootfs "$STORAGE:$DISK" --net0 "$NET0" --onboot "$ONBOOT" --ostype debian)
# Never destroy an existing or failed container automatically.
trap 'echo "Install failed. Inspect container $CTID; it has not been removed." >&2' ERR
step '3/5 Starting LXC and waiting for network'
(umask 022; pct start "$CTID")
IP=''
NET_FAILURE=''
source "$SRC/scripts/proxmox/network.sh"
repair_guest_permissions || die "Cannot correct container $CTID resolver permissions."
if ! ensure_network; then
  die "Network not ready. Container $CTID retained; fix its network before retrying. No packages installed."
fi
echo "IPv4: $IP; root and _apt DNS and required network endpoints reachable."
step '4/5 Installing dependencies and TaskFlow; running tests'
pct push "$CTID" "$TMP/taskflow.tar.gz" /root/taskflow.tar.gz
pct exec "$CTID" -- mkdir -p /root/taskflow-install
pct exec "$CTID" -- tar -xzf /root/taskflow.tar.gz -C /root/taskflow-install
pct exec "$CTID" -- env TASKFLOW_PORT="$PORT" bash /root/taskflow-install/setup.sh
pct exec "$CTID" -- rm -rf /root/taskflow-install /root/taskflow.tar.gz
step '5/5 Installation complete'
URL="http://$IP"; [[ $PORT == 80 ]] || URL+=":$PORT"
echo "TaskFlow: $URL/"
echo "Container $CTID | Update: run bash install.sh and choose Update."
trap - ERR
