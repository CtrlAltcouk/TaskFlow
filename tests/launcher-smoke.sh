#!/usr/bin/env bash
set -Eeuo pipefail
[[ $EUID == 0 ]] || { echo 'Run mock tests as root (CI uses sudo).'; exit 1; }
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf -- "$TMP"' EXIT
mkdir -p "$TMP/bin" "$TMP/archive/TaskFlow-main/server" "$TMP/work"
export TMPDIR="$TMP/work" MOCK_ARCHIVE="$TMP/source.tar.gz" MOCK_LOG="$TMP/launch.log"
cat >"$TMP/archive/TaskFlow-main/install.sh" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$@" > "$MOCK_LOG"
read -r answer
printf '%s\n' "$answer" >> "$MOCK_LOG"
MOCK
for file in setup.sh update.sh backup.sh package.json server/index.js; do
  touch "$TMP/archive/TaskFlow-main/$file"
done
tar -czf "$MOCK_ARCHIVE" -C "$TMP/archive" TaskFlow-main
for cmd in pct pvesh pvesm pveam ip; do
  printf '#!/bin/bash\nexit 99\n' >"$TMP/bin/$cmd"
done
cat >"$TMP/bin/curl" <<'MOCK'
#!/usr/bin/env bash
set -e
[[ ${MOCK_FAIL:-0} != 1 ]] || exit 22
found=0
while (( $# )); do
  case "$1" in
    https://codeload.github.com/CtrlAltcouk/TaskFlow/tar.gz/refs/heads/main) found=1; shift ;;
    -o) dest=$2; shift 2 ;;
    *) shift ;;
  esac
done
[[ $found == 1 && -n $dest ]]
cp "$MOCK_ARCHIVE" "$dest"
MOCK
chmod +x "$TMP/bin/"*
export PATH="$TMP/bin:$PATH"
printf 'menu input\n' | bash "$ROOT/scripts/proxmox/taskflow-lxc.sh" --dry-run
[[ $(cat "$MOCK_LOG") == $'--dry-run\nmenu input' ]]
[[ -z $(ls -A "$TMPDIR") ]]
rm "$MOCK_LOG"
if MOCK_FAIL=1 bash "$ROOT/scripts/proxmox/taskflow-lxc.sh"; then
  echo 'Failed download should fail closed' >&2; exit 1
fi
[[ ! -e $MOCK_LOG && -z $(ls -A "$TMPDIR") ]]
echo 'PASS: curl launcher, argument and stdin forwarding, temporary cleanup and download failure handling.'
