#!/usr/bin/env bash
# Run on the Proxmox host, not inside a container.
# Review this launcher and install.sh before running as root.
set -Eeuo pipefail
umask 077

die(){ printf 'TaskFlow: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die 'Run as root on the Proxmox host.'
for cmd in pct pvesh pvesm pveam ip curl tar mktemp; do
  command -v "$cmd" >/dev/null || die "Required command missing: $cmd"
done

WORK=$(mktemp -d)
trap 'rm -rf -- "$WORK"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf '\nDownloading TaskFlow from GitHub...\n'
if ! curl --fail --silent --show-error --location \
  --proto '=https' --proto-redir '=https' \
  --connect-timeout 20 --retry 2 --max-time 180 \
  'https://codeload.github.com/CtrlAltcouk/TaskFlow/tar.gz/refs/heads/main' \
  -o "$WORK/taskflow.tar.gz"; then
  die 'Download failed. The curl installer requires a public repository. For private access use the authenticated checkout instructions.'
fi

mkdir "$WORK/source"
tar -xzf "$WORK/taskflow.tar.gz" -C "$WORK/source" \
  --strip-components=1 --no-same-owner --no-same-permissions
for file in install.sh setup.sh update.sh backup.sh package.json server/index.js; do
  [[ -f "$WORK/source/$file" ]] || die "Incomplete source archive: $file"
done

# Keep stdin attached to the terminal for the interactive installer.
# Do not use exec: the EXIT trap must remove the temporary source checkout.
bash "$WORK/source/install.sh" "$@"
