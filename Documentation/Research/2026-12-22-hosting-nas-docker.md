# 2026-12-22 — Hosting on the NAS with Docker

Replaces decision 3 (hosting) and the release target of decision 7 in
[2026-12-20 — Initial architecture and hardware decisions](2026-12-20-initial-architecture-and-hardware-decisions.md).

## Context

StockPilot moved from the Beelink (Podman) to the UGREEN NAS (Docker) on 21 December 2026. IRobot was never deployed
to the Beelink.

## Decision

- IRobot runs on the same NAS as its own Compose project: own SQL Server container, own volume, own secrets. An
  upgrade or a mistake in one project does not touch the other.
- Releases use two Azure DevOps pipelines in the existing **StockPilot** project, because the agent on the NAS is
  registered in that project's `stockpilot-prod` environment. No second agent is needed.
- IRobot is its own Tailscale machine named `irobot`. StockPilot uses a Tailscale Service because two servers could
  host it; IRobot has one server, so the machine name is enough for the URL.
- The robot connects over the home network on port 5180, and that port answers only `/ws/robot`.
- The seed runs only on an empty database, so deleted sample maps do not come back with a release.

## Consequences

- A second SQL Server uses up to 2 GB of the NAS memory.
- The Podman files and the GitHub `cd.yml` workflow (which never started) are removed.
