# TaskFlow

Standalone shared household task and project management. Opens directly to the task list; no login or profile selection. **Trusted LAN/VPN only. Anyone with network access can read, change and delete everything. Never expose directly to the internet.** A reverse proxy must preserve the Host header. No Windows, Active Directory, corporate data or external portal.

Development preview v0.1.0. Do not treat as a verified production release yet. Existing frontend and hierarchy algorithms are retained; the backend is rewritten for local SQLite with atomic aggregate writes, version checks and a local audit ledger. Task assignments use independent local IDs; completion timestamps are recorded but no person is claimed as the actor.

## Run locally

Node.js 24 LTS, no npm dependencies.

```sh
npm test
npm start
```

Open http://127.0.0.1:3000. Set TASKFLOW_HOST=0.0.0.0 only on a protected LAN, TASKFLOW_PORT to change port and TASKFLOW_DB to specify database location. The default database is data/taskflow.sqlite. Add people in Settings, then select them on tasks. Everyone is the default filter; no profile prompt.

## Proxmox helper (development preview)

Download or clone the private repository with an authorised read-only SSH deploy key (or transfer a reviewed checkout to your chosen Proxmox node). Never embed a personal access token in a URL or script, and do not pipe an unreviewed network response into a root shell. GitHub credentials stay on the host, not in the LXC.

From a reviewed checkout on your selected Proxmox host:

```sh
bash install.sh
```

The helper uses whiptail when available on an interactive terminal, otherwise a numbered text menu. No host packages are installed just to display the menu.

- **Default:** automatic free CT ID, unprivileged Debian 12, 2 cores, 2 GB RAM, 8 GB disk, 512 MiB swap, DHCP, port 3000, start on boot. Automatically selects active storage (prefers local-lvm for disks and local for templates) and a Linux bridge (prefers vmbr0). Review the full plan before confirming.
- **Advanced:** choose CT ID, hostname, CPU, RAM, disk, swap, active disk/template storage, bridge, DHCP or static IPv4/CIDR and gateway, HTTP port (80 or 1024–65535), and start-on-boot.
- **Update:** select an existing running TaskFlow CT by ID. The existing update helper tests new code, verifies a database backup, retains prior application files, switches code and checks service health. Obtain and review the updated checkout first. Database rollback is manual to avoid losing newer data.
- **Exit:** cancel without making changes.

Choose an appropriate trusted LAN bridge; DHCP or static networking must provide internet access for initial dependency installation. For the default port, open http://CONTAINER-IP:3000/; port 80 permits the bare IPv4 address. No application login.

Preview any plan without making changes:

```sh
bash install.sh --dry-run
```

The old positional command is still supported: `bash install.sh 120 local-lvm vmbr0 local` (replace the ID and storage/bridge names). The installer never automatically destroys a failed container. Node.js 24.24.0 is pinned to the published SHA-256 for the Linux x64 archive. A non-root service runs TaskFlow; port 80 uses a scoped bind capability.

Inside the LXC, run `bash /opt/taskflow/backup.sh` to create an online SQLite backup. Store copies off the LXC, for example on TrueNAS.

## Backups

The UI exports and restores the entire TaskFlow instance (tasks, assignments, people, lookups), not corporate backup formats. Restore replaces current data atomically; export first. Full database backups include the audit ledger. Do not copy an active SQLite database without its WAL; use the backup script when installed.

## Branding

Existing task tracker CSS remains. The header wordmark and favicon use outlines generated from the owner-supplied Modified Dela Gothic One font, with white Task (#ffffff) and exact CtrlAlt pink Flow (#f7a4a2), as defined in the CtrlAlt website source. The SVG needs no font download or external request. No other interface colours were changed.

## Development status

Initial API integration tests and CI are included. Browser and live Proxmox LXC testing are required before a release. No corporate data, credentials, Git history, or staff seed names are included.
