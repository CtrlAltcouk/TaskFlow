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

Download the private repository from GitHub or clone it with an authorised, read-only SSH deploy key on the chosen Proxmox node. Review the scripts before running them as root. Never embed a personal access token in the URL or script.

From the checked-out source on the Proxmox host:

```sh
bash install.sh 120 local-lvm vmbr0 local
```

Replace the example CT ID and storage/bridge names with available values on your node. The installer checks for an existing ID, asks for explicit approval, creates an unprivileged Debian 12 LXC (2 CPU, 2 GB RAM, 8 GB disk, DHCP), verifies the downloaded Node.js archive checksum, runs the tests, installs the app as an unprivileged systemd service and prints its IP address. Default port 3000. The installer does not access GitHub from the container, and it does not destroy a failed container.

To update, obtain and review the new source, then run `bash update.sh 120` from that checkout on the host. The script tests the new code, stops TaskFlow, creates a verified database backup, retains the prior application directory, switches code and checks health. Database rollback is manual to avoid discarding later data. No automatic updates from a mutable branch.

Inside the LXC, run `bash /opt/taskflow/backup.sh` to create an online SQLite backup. Store copies off the LXC, for example on TrueNAS.

## Backups

The UI exports and restores the entire TaskFlow instance (tasks, assignments, people, lookups), not corporate backup formats. Restore replaces current data atomically; export first. Full database backups include the audit ledger. Do not copy an active SQLite database without its WAL; use the backup script when installed.

## Branding

Existing task tracker CSS remains. The header wordmark and favicon use outlines generated from the owner-supplied Modified Dela Gothic One font, with white Task (#ffffff) and exact CtrlAlt pink Flow (#f7a4a2), as defined in the CtrlAlt website source. The SVG needs no font download or external request. No other interface colours were changed.

## Development status

Initial API integration tests and CI are included. Browser and live Proxmox LXC testing are required before a release. No corporate data, credentials, Git history, or staff seed names are included.
