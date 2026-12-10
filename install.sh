#!/usr/bin/env bash
# Run from a reviewed TaskFlow checkout on the selected Proxmox node.
set -Eeuo pipefail
umask 077
die(){ echo "TaskFlow: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die 'Run as root on the Proxmox host.'
command -v pct >/dev/null && command -v pveam >/dev/null || die 'Proxmox host required.'
SRC=$(cd -- "$(dirname -- "$0")" && pwd)
[[ -f "$SRC/setup.sh" && -f "$SRC/server/index.js" ]] || die 'Complete TaskFlow checkout required.'
CTID=${1:-}
STORAGE=${2:-local-lvm}
BRIDGE=${3:-vmbr0}
TEMPLATE_STORAGE=${4:-local}
PORT=${TASKFLOW_PORT:-3000}
[[ $CTID =~ ^[0-9]+$ ]] && (( CTID >= 100 && CTID <= 999999999 )) || die 'Usage: bash install.sh CTID [storage] [bridge] [template-storage]'
[[ $PORT =~ ^[0-9]+$ ]] && (( PORT >= 1024 && PORT <= 65535 )) || die 'Invalid port.'
pvesh get /cluster/nextid --vmid "$CTID" >/dev/null || die 'Container/VM ID is already used.'
pvesm status --storage "$STORAGE" >/dev/null || die 'Container storage not available.'
ip link show "$BRIDGE" >/dev/null || die 'Network bridge not available.'
echo "Create unprivileged Debian 12 LXC $CTID on $STORAGE, DHCP on $BRIDGE, 2 cores, 2 GB RAM, 8 GB disk, port $PORT."
echo 'No login. Only use a trusted LAN/VPN; never expose this app to the internet.'
read -r -p 'Type INSTALL to continue: ' choice
[[ $choice == INSTALL ]] || die 'Cancelled; nothing created.'
pveam update
TEMPLATE=$(pveam available --section system | awk '$2 ~ /^debian-12-standard_.*amd64.tar/ {print $2}' | sort -V | tail -1)
[[ -n $TEMPLATE ]] || die 'Debian 12 AMD64 template unavailable.'
if ! pveam list "$TEMPLATE_STORAGE" | grep -Fq "$TEMPLATE"; then pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"; fi
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tar -C "$SRC" -czf "$TMP/taskflow.tar.gz" public server tests package.json setup.sh backup.sh
pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" --hostname taskflow --unprivileged 1 --cores 2 --memory 2048 --swap 512 --rootfs "$STORAGE:8" --net0 "name=eth0,bridge=$BRIDGE,ip=dhcp" --onboot 1 --ostype debian
# Do not destroy a container automatically if installation fails.
pct start "$CTID"
for attempt in $(seq 1 30); do
  pct exec "$CTID" -- true >/dev/null 2>&1 && break
  sleep 2
done
pct push "$CTID" "$TMP/taskflow.tar.gz" /root/taskflow.tar.gz
pct exec "$CTID" -- mkdir -p /root/taskflow-install
pct exec "$CTID" -- tar -xzf /root/taskflow.tar.gz -C /root/taskflow-install
pct exec "$CTID" -- env TASKFLOW_PORT="$PORT" bash /root/taskflow-install/setup.sh
pct exec "$CTID" -- rm -rf /root/taskflow-install /root/taskflow.tar.gz
IP=$(pct exec "$CTID" -- ip -4 -o addr show dev eth0 | awk '{print $4}' | cut -d/ -f1 | head -1)
echo "TaskFlow installed: http://$IP:$PORT/"
echo "Container $CTID. Keep access on your trusted LAN/VPN."
