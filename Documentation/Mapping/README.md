# Mapping Module (Phase 4)

Navimow-style indoor mapping built on a dock-relative coordinate frame (`(0, 0)` = dock, `+X` forward, `+Y` left, millimetres).

- **Tables**: `dbo.Map`, `dbo.WorkArea`, `dbo.NoGoZone`, `dbo.Channel`.
- **Domain invariants** (`Irb.Core.Domain.Maps.Map`):
  - Every child mutation increments `Map.Version` so connected robots auto-sync.
  - Every map can be deleted. Deleting a robot's active map stops a running clean; the robot's first other map (by name) takes over.
    Without another map the robot has no active map: its own copy is emptied when it is online, and cleaning is refused.
  - A new map becomes the active map when the robot has none.
  - Cleaning zones (work areas) require ≥ 3 corners, ≥ 0.5 m², and no self-intersection; overlapping zones are allowed.
  - Forbidden areas (no-go zones) require ≥ 3 corners and no self-intersection; they may overlap zones or exist standalone before cleaning zones are added.
  - Paths (channels) require ≥ 2 points and width 200–1000 mm (default 400 mm); they can be driven freely to connect zones without endpoint proximity restrictions.
- **Endpoints**: `/api/v1/maps` with child routes `/work-areas`, `/no-go-zones`, and `/channels`.
- **Frontend**: `Client-Web/src/app/features/maps` (light blueprint editor displaying semi-transparent overlapping cleaning zones, forbidden areas, and paths with `+ Add Zone` on the selected map and delete actions; no `+ Draw No-Go` button) and `features/mapping` (full-screen **Create Zone** wizard with zone type selector for **Cleaning zone**, **Forbidden area**, or **Path**, optional **Zone name**, dual single-axis proportional joysticks, live traced path with start anchor/ring preview, free driving for paths, pose preservation on non-empty maps, `Reset start`, almost-closed detection that enables **Create & Save**, and API-confirmed saving, reusing the persisted Direct pairing token from `/settings`).
- **Recording on a phone**: only the driving step is landscape. On an upright phone `LandscapeStage` turns it, as on `/remote`; the form before it stays upright because it needs the keyboard. The map zooms out when the robot nears the edge, so the whole recorded path stays visible. Leaving the page while recording sends `rec.cancel`, otherwise the robot keeps recording.
- **Other pages** stay upright, also when the phone lies on its side: `LandscapeStage` then turns the page back. Tablets and desktops are never turned.
- **Zooming**: pinch with two fingers or use the mouse wheel; a double tap shows the whole map again. Fields have 16 px text on touch screens, because Safari on iPhone otherwise zooms the page in and leaves it that way.
- **Adding a map**: the `+` at the top of `/map` asks for the name.
- **Deleting a map**: the bin next to `+ Add Zone` on `/map` deletes the selected map with all its zones and paths, after a question. For the robot's active map the question also says which map takes over, or that cleaning needs a new map. Schedules for the deleted zones stay in the list, but no longer start.

## Moving the dock

Zones, forbidden areas and paths are stored relative to the dock, not to the room. When the dock moves or turns, the
whole map moves along with it, so forbidden areas no longer cover the right spot. **Set home** on the robot
([steps](../../Firmware/README.md#setting-home-after-moving-the-dock)) puts the robot back at `(0, 0)`, but does not correct
the map. Either put the dock back in its old place, or delete the old zones and record them again. Pause the schedules
until then.
