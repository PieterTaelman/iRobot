# IRobot Documentation

Living documentation is kept in sync with the code. Historical decision records live under `Research/` and are never
edited once accepted.

## Index

| Document | Contents |
|---|---|
| [Robots module](Robots/README.md) | Robot entity, API endpoints, DB table, live status, SignalR hub, Quartz audit job |
| [Mapping module (Phase 4)](Mapping/README.md) | Navimow-style maps, work areas, no-go zones, channels, wizard & geometry rules |
| [Robot Gateway & Relay (Phases 3/5/7)](Gateway/README.md) | Direct `wss://`, `/ws/robot` gateway, map sync, telemetry cache, simulator |
| [Cleaning Runs & Schedules (Phase 6)](RunsAndSchedules/README.md) | Run lifecycle, trail storage, weekly Belgian-time Quartz scheduling |
| [Podman Deployment (Phase 7)](../deploy/podman/README.md) | Rootless Podman Quadlet setup for the Beelink server |
| [Own Home CA Certs (Phase 3)](../deploy/certs/README.md) | Generating CA & M5Stack Core2 HTTPS/wss certificates |
| [Firmware](../Firmware/README.md) | M5Stack Core2 + USB Module v1.2 pins, memory budget, dual-core firmware |
| [Project roadmap](../IRobot-Plan.md) | Full 8-phase plan across firmware, server and mobile app |

## Decision records (`Research/`)

- [2026-12-22 — M5Stack Core2 replaces the M5StickC Plus](Research/2026-12-22-core2-replaces-stickc-plus.md)
- [2026-12-20 — Initial architecture and hardware decisions](Research/2026-12-20-initial-architecture-and-hardware-decisions.md)
