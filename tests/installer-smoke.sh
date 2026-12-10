#!/usr/bin/env bash
set -Eeuo pipefail
[[ $EUID == 0 ]] || { echo 'Run mock tests as root (CI uses sudo).'; exit 1; }
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
export MOCK_LOG="$TMP/log"
: > "$MOCK_LOG"
mkdir "$TMP/bin"
cat > "$TMP/bin/pvesh" <<'MOCK'
#!/bin/bash
if [[ $* == *--vmid* ]]; then [[ $* != *999* ]]; else echo '"120"'; fi
MOCK
cat > "$TMP/bin/pvesm" <<'MOCK'
#!/bin/bash
echo 'Name Type Status Total Used Available %'
case "$*" in
  *rootdir*) echo 'local-lvm lvmthin active 100 0 100 0'; echo 'disabled dir disabled 100 0 100 0';;
  *vztmpl*) echo 'local dir active 100 0 100 0';;
esac
MOCK
cat > "$TMP/bin/ip" <<'MOCK'
#!/bin/bash
echo '3: vmbr0: <BROADCAST,UP> mtu 1500'
echo '4: vmbr1: <BROADCAST,UP> mtu 1500'
MOCK
cat > "$TMP/bin/pct" <<'MOCK'
#!/bin/bash
if [[ $1 == list ]]; then echo 'VMID Status Lock Name'; echo '120 running taskflow'; elif [[ $* == 'exec 120 -- test -f /etc/systemd/system/taskflow.service' ]]; then exit 0; else echo "$*" >> "$MOCK_LOG"; exit 99; fi
MOCK
cat > "$TMP/bin/pveam" <<'MOCK'
#!/bin/bash
echo "$*" >> "$MOCK_LOG"; exit 99
MOCK
chmod +x "$TMP/bin/"*
export PATH="$TMP/bin:$PATH" TASKFLOW_PLAIN_MENU=1
unset TASKFLOW_PORT
run(){ bash "$ROOT/install.sh" "$@"; }
out=$(printf '1\n' | run --dry-run)
grep -Fq 'Container: 120 (taskflow)' <<<"$out"
grep -Fq 'HTTP port: 3000' <<<"$out"
grep -Fq 'DRY RUN: no changes made.' <<<"$out"
out=$(printf '2\n121\nhouse-tasks\n4\n4096\n16\n0\n1\n1\n2\n2\n192.168.1.50/24\n192.168.1.1\n80\n2\n' | run --dry-run)
grep -Fq 'Container: 121 (house-tasks)' <<<"$out"
grep -Fq 'CPU: 4 | RAM: 4096 MiB | Swap: 0 MiB | Disk: 16 GiB' <<<"$out"
grep -Fq 'Network: vmbr1 | IPv4: 192.168.1.50/24 gateway 192.168.1.1' <<<"$out"
grep -Fq 'HTTP port: 80 | Start on boot: 0' <<<"$out"
out=$(printf '3\n120\n' | run --dry-run)
grep -Fq 'DRY RUN: update CT 120' <<<"$out"
out=$(printf '4\n' | run 2>&1)
grep -Fq 'Cancelled' <<<"$out"
out=$(printf '1\nNO\n' | run 2>&1)
grep -Fq 'Cancelled' <<<"$out"
out=$(run --dry-run 123 local-lvm vmbr0 local)
grep -Fq 'Container: 123' <<<"$out"
if run --dry-run 999 local-lvm vmbr0 local; then echo 'Used ID was accepted' >&2; exit 1; fi
if run --dry-run 123 disabled vmbr0 local; then echo 'Disabled storage was accepted' >&2; exit 1; fi
[[ ! -s $MOCK_LOG ]] || { cat "$MOCK_LOG"; exit 1; }
echo 'PASS: default, advanced static IP, update, cancellation, legacy, invalid ID and storage. No mutating mock commands ran.'
