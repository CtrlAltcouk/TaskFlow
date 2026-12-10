#!/usr/bin/env bash
# Run on the Proxmox host from the reviewed new TaskFlow checkout.
set -Eeuo pipefail
umask 077
[[ $EUID -eq 0 ]] && command -v pct >/dev/null || { echo 'Run as root on Proxmox.' >&2; exit 1; }
CTID=${1:-}
[[ $CTID =~ ^[0-9]+$ ]] || { echo 'Usage: bash update.sh CTID' >&2; exit 1; }
SRC=$(cd -- "$(dirname -- "$0")" && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tar -C "$SRC" -czf "$TMP/taskflow.tar.gz" public server tests package.json backup.sh
pct exec "$CTID" -- test -f /etc/systemd/system/taskflow.service
echo "Update TaskFlow container $CTID from this checkout; back up database first."
read -r -p 'Type UPDATE to continue: ' confirm
[[ $confirm == UPDATE ]] || exit 1
STAGE=$(pct exec "$CTID" -- mktemp -d /root/taskflow-update.XXXXXX)
[[ $STAGE =~ ^/root/taskflow-update\.[A-Za-z0-9]+$ ]] || exit 1
pct push "$CTID" "$TMP/taskflow.tar.gz" "$STAGE/app.tar.gz"
pct exec "$CTID" -- tar -xzf "$STAGE/app.tar.gz" -C "$STAGE"
pct exec "$CTID" -- bash -s -- "$STAGE" <<'INNER'
set -Eeuo pipefail
stage=$1
export PATH="/opt/taskflow-node/bin:$PATH"
cd "$stage"; npm test
systemctl stop taskflow
if ! backup=$(bash /opt/taskflow/backup.sh); then systemctl start taskflow; echo 'Database backup failed; original service restarted.' >&2; exit 1; fi
old=$(mktemp -d /opt/taskflow-previous.XXXXXX)
rmdir "$old"
mv /opt/taskflow "$old"
rollback(){ systemctl stop taskflow || true; rm -rf /opt/taskflow; mv "$old" /opt/taskflow; echo "Update failed. Database backup: $backup. Old code restored; database not automatically overwritten." >&2; systemctl start taskflow || true; }
trap rollback ERR
install -d -m 0755 /opt/taskflow
cp -a public server tests package.json backup.sh /opt/taskflow/
chown -R root:root /opt/taskflow
chmod -R a+rX,go-w /opt/taskflow
systemctl start taskflow
port=$(sed -n 's/^Environment=TASKFLOW_PORT=//p' /etc/systemd/system/taskflow.service)
healthy=0
for attempt in $(seq 1 30); do if curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null; then healthy=1; break; fi; sleep 1; done
[[ $healthy == 1 ]]
trap - ERR
echo "Updated. Previous code: $old; verified database backup: $backup"
INNER
pct exec "$CTID" -- rm -rf "$STAGE"
