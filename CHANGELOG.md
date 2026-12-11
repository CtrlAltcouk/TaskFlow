# Changelog

## 0.1.0 — development preview

- Standalone shared workspace, SQLite persistence and local people.
- Retained task list, dashboard, Gantt, hierarchy and lookup UI.
- No login or profile selection; timestamps without personal attribution.
- Initial API regression test and CI workflow.
- Proxmox LXC installation, backup and staged update helper scripts.

- Community Scripts-inspired Default, Advanced, Update and Exit menu, automatic CT ID/storage selection, static IPv4, progress stages and read-only dry-run.
- Pinned Node.js archive SHA-256 and optional port 80 for bare-IP access.

- Public curl-based Proxmox bootstrap launcher, with authenticated checkout fallback while the repository remains private.

- Wait for LXC IPv4, routing, DNS and download endpoint connectivity before package installation. Offer container-only DNS recovery and retry, and fail on stale package indexes.

- Expand hierarchy diagram to available screen width and height, default to readable 100% zoom, improve pointer-capture panning and retain pan position on refresh; Fit Diagram fits both axes.

- Replace legacy orange throughout the interface with CtrlAlt brand pink (#F7A4A2), including charts, badges and hierarchy. Preserve readable accent text in light mode.
