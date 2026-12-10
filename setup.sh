#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
die(){ echo "TaskFlow: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die 'Run as root inside a fresh Debian 12 container.'
[[ ! -e /opt/taskflow && ! -e /var/lib/taskflow && ! -e /etc/systemd/system/taskflow.service ]] || die 'Existing deployment detected; use update.sh.'
SRC=$(cd -- "$(dirname -- "$0")" && pwd)
[[ -f "$SRC/server/index.js" && -f "$SRC/package.json" ]] || die 'Complete TaskFlow checkout required.'
[[ $(uname -m) == x86_64 ]] || die 'This installer currently supports x86-64 only.'
PORT=${TASKFLOW_PORT:-3000}
[[ $PORT =~ ^[0-9]+$ ]] && (( PORT == 80 || (PORT >= 1024 && PORT <= 65535) )) || die 'Port must be 80 or 1024–65535.'
export DEBIAN_FRONTEND=noninteractive
# Fail on stale/unreachable repositories instead of proceeding with old indexes.
for host in deb.debian.org security.debian.org nodejs.org; do
  timeout 10 getent ahostsv4 "$host" >/dev/null || die "Root DNS failed for $host; check container DNS and gateway."
  timeout 10 runuser -u _apt -- getent ahostsv4 "$host" >/dev/null || die "_apt DNS failed for $host; inspect resolver file permissions."
done
apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 -o APT::Update::Error-Mode=any update
apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 install -y ca-certificates curl xz-utils sqlite3
NODE_VERSION=v24.24.0
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
ARCHIVE="node-$NODE_VERSION-linux-x64.tar.xz"
curl --fail --silent --show-error --location --proto '=https' "https://nodejs.org/dist/$NODE_VERSION/$ARCHIVE" -o "$TMP/$ARCHIVE"
(cd "$TMP"; printf '%s  %s\n' 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17' "$ARCHIVE" | sha256sum -c -)
install -d -m 0755 /opt/taskflow-node
tar -xJf "$TMP/$ARCHIVE" --strip-components=1 --no-same-owner -C /opt/taskflow-node
chown -R root:root /opt/taskflow-node
chmod -R a+rX,go-w /opt/taskflow-node
export PATH="/opt/taskflow-node/bin:$PATH"
(cd "$SRC"; npm test)
id taskflow >/dev/null 2>&1 || useradd --system --home-dir /var/lib/taskflow --shell /usr/sbin/nologin taskflow
install -d -m 0755 /opt/taskflow
cp -a "$SRC/public" "$SRC/server" "$SRC/tests" "$SRC/package.json" "$SRC/backup.sh" /opt/taskflow/
chown -R root:root /opt/taskflow
chmod -R a+rX,go-w /opt/taskflow
install -d -m 0700 -o taskflow -g taskflow /var/lib/taskflow
runuser -u taskflow -- /opt/taskflow-node/bin/node --version || die 'Service user cannot execute Node.js.'
runuser -u taskflow -- test -r /opt/taskflow/server/index.js || die 'Service user cannot read application.'
cat >/etc/systemd/system/taskflow.service <<EOF
[Unit]
Description=TaskFlow shared household task tracker
After=network.target
[Service]
Type=simple
User=taskflow
Group=taskflow
WorkingDirectory=/opt/taskflow
Environment=TASKFLOW_HOST=0.0.0.0
Environment=TASKFLOW_PORT=$PORT
Environment=TASKFLOW_DB=/var/lib/taskflow/taskflow.sqlite
ExecStart=/opt/taskflow-node/bin/node /opt/taskflow/server/index.js
Restart=on-failure
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/taskflow
UMask=0077
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now taskflow
for attempt in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/api/health"; then echo; echo "TaskFlow is running on port $PORT."; exit 0; fi
  sleep 1
done
journalctl -u taskflow -n 30 --no-pager >&2
die 'Health check failed. Inspect the service before retrying.'
