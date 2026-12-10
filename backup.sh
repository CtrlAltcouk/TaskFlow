#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
DB=${TASKFLOW_DB:-/var/lib/taskflow/taskflow.sqlite}
DIR=${1:-/var/backups/taskflow}
[[ -f $DB ]] || { echo 'Database missing.' >&2; exit 1; }
mkdir -p "$DIR"
DEST=$(mktemp "$DIR/taskflow-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX.sqlite")
# SQLite online backup includes committed WAL contents and the audit ledger.
sqlite3 "$DB" ".backup '$DEST'"
[[ $(sqlite3 "$DEST" 'PRAGMA integrity_check;') == ok ]] || { rm -f "$DEST"; echo 'Backup integrity check failed.' >&2; exit 1; }
chmod 0600 "$DEST"
echo "$DEST"
