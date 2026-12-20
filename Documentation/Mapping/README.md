# Mapping Module (Phase 4)

Navimow-style indoor mapping built on a dock-relative coordinate frame (`(0, 0)` = dock, `+X` forward, `+Y` left, millimetres).

- **Tables**: `dbo.Map`, `dbo.WorkArea`, `dbo.NoGoZone`, `dbo.Channel`.
- **Domain invariants** (`Irb.Core.Domain.Maps.Map`):
  - Every child mutation increments `Map.Version` so connected robots auto-sync.
  - Deleting a robot's active map throws `DomainException` (HTTP 400).
  - Work areas require ≥ 3 corners, ≥ 0.5 m², and no self-intersection.
  - No-go zones must overlap or touch at least one work area.
  - Channels require ≥ 2 points, width 200–1000 mm (default 400 mm), and both ends within 500 mm of a work area.
- **Endpoints**: `/api/v1/maps` with child routes `/work-areas`, `/no-go-zones`, and `/channels`.
- **Frontend**: `Client-Web/src/app/features/maps` (light blueprint editor + finger-drawn no-go rectangles) and `features/mapping` (full-screen wizard with dual single-axis proportional joysticks + hold-to-erase + Done, reusing the persisted Direct pairing token from `/settings`).
