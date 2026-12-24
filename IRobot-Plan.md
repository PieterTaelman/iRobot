# IRobot: plan for the robot firmware, the .NET server and the mobile Angular app

Goal: control the Roomba 965 from a phone. Map rooms like a Navimow lawn mower (drive the edge, then add no-go
zones), clean the work areas in lanes, and keep maps, runs and schedules on a home server.

Starting point (already working, 2026-12-19): `RoombaReadout` (PlatformIO, laptop on COM3). It has sensor stream,
arrow-key driving in Safe mode, odometry, learn mode, zones, a lane planner and cleaning runs. Its logic is in
`RoombaReadout/lib/RoombaOI`, written so it can move to the M5. There are 13 unit tests, including a simulated
cleaning run that avoids a no-go zone.

Template for the server and the app: **StockPilot** (`C:\Users\piete\Desktop\Projects\StockPilot`). We bootstrap with
its `Documentation/ProjectSetup/Setup_Project.md` and copy its patterns one to one:
- .NET 10, Clean Architecture, **martinothamar/Mediator v3** (CQRS), FluentValidation, EF Core + SQL Server with SSDT.
- Aspire 13.6 for local development.
- Angular 22 with **NgRx SignalStore + Events**: that is the "mediator" on the frontend. Components dispatch events,
  stores react.
- Optimus UI, Tailwind 4, SignalR.

---

## 0. Decisions

| # | Decision | Status |
|---|---|---|
| 1 | **Robot hardware: M5Stack Core2 + M5 USB Module v1.2.** The Core2 (classic ESP32) cannot be a USB host itself. The module adds a **MAX3421E** USB host chip over SPI, and the Roomba's micro-USB cable plugs into its USB-A socket. The module is an M-Bus module made to stack under Core/Core2/CoreS3, so it **stacks directly on the Core2**, without jumper wires (§3.1). | ✅ decided (2026-12-22, replaces the M5StickC Plus from 2026-12-19) |
| 2 | Project name and prefix | proposal: `IRobot`, prefix `Irb` (`Irb.Core.Domain`, …, selector prefix `irb-`) |
| 3 | **Hosting: like StockPilot.** A Docker Compose project on the UGREEN NAS, the database `IRobotDatabase` on SQL Server 2022 Express in a container, the Angular app served by the API (same origin), and Tailscale for the phone outside the home. | ✅ decided |
| 4 | **Server ↔ Core2 link.** The Core2 opens the connection itself (outgoing WebSocket to the NAS), so no port is needed on the Core2 or on the router. On the NAS one port is opened **on the LAN only** (`5180`, never forwarded on the router) for `/ws/robot`, with a robot API key. The rest of the API stays at `127.0.0.1` behind Tailscale, as in StockPilot. | ✅ decided: open the port |
| 5 | **HTTPS directly to the Core2: yes, possible.** The Core2 runs a small web server with **HTTPS + secure WebSocket (`wss://`)** (ESP-IDF `esp_https_server`, about 40–50 KB RAM per TLS connection, a one-time handshake of about 1 s, then the delay stays low). The browser only accepts it with a trusted certificate, so we make our **own small certificate authority (CA)** once: install its root certificate on the phone, and give the Core2 a certificate for its fixed IP and `irobot.local`. Then the app, loaded over https from the NAS/Tailscale, can talk to the Core2 directly while the phone is on the home Wi-Fi, and stays installable as a PWA. Fallback without the CA: open the app over LAN http. | ✅ decided: HTTPS with own CA (details §3.3) |
| 6 | Authentication | Like StockPilot: none for now (`ICurrentUser` stub); network access is the protection (Tailscale + LAN). Direct link: pairing token. |
| 7 | CI/CD | Like StockPilot: GitHub Actions for PRs, Azure Pipelines build + release to the NAS. Firmware build in CI with `pio run` + `pio test -e native`. |

---

## 1. Architecture

```mermaid
flowchart LR
    subgraph Robot["Roomba 965"]
        OI["Micro-USB service port<br/>Open Interface (CDC-ACM)"]
    end
    subgraph USBM["M5 USB Module v1.2"]
        MAX["MAX3421E USB host<br/>USB-A socket"]
    end
    subgraph M5["M5Stack Core2 (ESP32)"]
        USB["CDC-ACM link<br/>(SPI to MAX3421E)"]
        CORE["RoombaOI core (from RoombaReadout):<br/>parser, sensors, odometry, drive safety,<br/>map, planner, mission"]
        REC["Map recorder<br/>(boundary / no-go / channel / eraser)"]
        WSS["Direct HTTPS + WebSocket server<br/>wss://irobot.local/ws"]
        WSC["Server link<br/>WebSocket client"]
        FS["LittleFS: active map,<br/>Wi-Fi + API key"]
        USB <--> CORE
        CORE <--> REC
        CORE <--> WSS
        CORE <--> WSC
        CORE <--> FS
    end
    subgraph Server["NAS: Irb.WebApi (container)"]
        GW["RobotGateway<br/>/ws/robot (LAN port)"]
        MED["Mediator v3<br/>commands, queries, notifications"]
        HUB["SignalR /hubs/robot"]
        DB[("SQL Server<br/>IRobotDatabase")]
        Q["Quartz: scheduled runs"]
        GW <--> MED
        MED <--> DB
        MED --> HUB
        Q --> MED
    end
    subgraph Phone["Phone: Angular app (mobile)"]
        APP["Remote, Mapping, Maps,<br/>Runs, Schedules, Status"]
    end
    OI <-- "micro-USB cable" --> MAX
    MAX <-- "SPI over the M-Bus" --> USB
    WSC <-- "WebSocket, outgoing from the Core2<br/>(LAN port on the NAS)" --> GW
    APP <-- "1. direct: drive + mapping (lowest delay)" --> WSS
    APP <-- "2. REST + SignalR: maps, runs, history<br/>(and relay remote control)" --> Server
```

### Who does what

| Part | Responsibility |
|---|---|
| **M5 firmware** | Everything that has to be fast or safe: the 66 Hz control loop, odometry, the deadman timeouts, Safe mode only, no-go checks while driving, recording maps, planning and running lanes. It keeps working when the server or Wi-Fi drops (a running clean finishes, manual driving stops). |
| **Server** | Source of truth for maps, work areas, no-go zones, channels, runs, schedules and robot settings. It pushes the active map to the robot, starts scheduled runs, keeps history, and relays telemetry and commands when the app is not on the LAN. |
| **Angular app** | Mobile UI: joystick remote, Navimow-style mapping wizard, map editor (draw no-go zones), start and stop cleaning, run history, schedules, robot status. |

### Two ways to reach the robot (your requirement: direct first, server as a bonus)

| Path | Used for | Delay | Notes |
|---|---|---|---|
| **Direct**: app ↔ Core2 `wss://` | Remote control, mapping (live path), live status | ~10–30 ms on Wi-Fi | Phone on the home Wi-Fi, own CA installed on the phone (§3.3). A pairing token is sent in the first message. |
| **Relay**: app ↔ SignalR ↔ server ↔ Core2 WebSocket | The same, when the phone is away from home or direct fails | +20–60 ms | Nice-to-have (phase 7). Same message format, so the robot doesn't care. |
| **Server REST** | Maps, runs, schedules, settings | not time-critical | Always through the server. |

The app's `RobotLink` service picks the path automatically: it tries `wss://<robot IP>/ws` first (IP from the
server's robot settings), and falls back to the relay. The page shows which path is active.

---

## 2. Mapping: the Navimow principle, indoors

Concepts (names in the app):

| Concept | Meaning | Made by |
|---|---|---|
| **Map** | Everything for one home, origin = the **dock** (0, 0), heading 0 = the direction the robot faces when docked | "Create map" |
| **Work area** (Boundary) | A room or part of one. **Everything inside is cleaned by default.** | Driving around the edge |
| **No-go zone** (Off-limit island) | Area inside a work area the robot never enters (rug fringe, cables, pet bowls) | Driving around it **or** drawing it on the map (rectangle or polygon) |
| **Channel** | Driven path from one work area to another (through a door, a hallway); the robot may only cross between areas here | Driving from area A to area B |
| **Eraser** | Hold it: the robot backs up along the recorded line and erases it, then you record that part again | Button while recording |

### The "Create map" flow (wizard on the phone)

```mermaid
stateDiagram-v2
    [*] --> OnDock: robot on dock, app connected (direct)
    OnDock --> Undocking: Create map (reset pose = dock)
    Undocking --> DriveToStart: reversed 35 cm
    DriveToStart --> RecordBoundary: "Reached starting point"
    RecordBoundary --> RecordBoundary: joystick, max 150 mm/s, Eraser (hold)
    RecordBoundary --> Closable: back within 30 cm of the start
    Closable --> RecordBoundary: drive on
    Closable --> AreaSaved: Done (loop closed, simplified, saved)
    AreaSaved --> AddMore
    AddMore --> RecordBoundary: + Boundary (next work area)
    AddMore --> RecordNoGo: + Off-limit island
    AddMore --> RecordChannel: + Channel
    RecordNoGo --> AreaSaved: Done
    RecordChannel --> AreaSaved: Done (must start and end in a work area)
    AddMore --> Finish: Save map
    Finish --> [*]: Seek dock
```

Rules (checked in the M5 recorder and again in the server's domain):
- A work area needs at least 3 corners and at least 0.5 m², and must not cross itself. **Done** only appears when the
  robot is back within 30 cm of the starting point. Closing the loop joins the last point to the first.
- A no-go zone must lie at least partly inside a work area. Drawn no-go zones are snapped to the map.
- A channel starts and ends within 50 cm of a work area. In the planner it is a corridor 40 cm wide.
- Recording speed is at most 150 mm/s, and a point is recorded every 30 mm. The polygon is simplified with
  Douglas-Peucker (tolerance 20 mm).
- Every map change increases `Map.Version`. The robot compares versions and downloads the new map.

### Planner changes (in `lib/RoombaOI`, extending the existing `Planner`)

- Passable = (inside any work area **or** inside a channel corridor), minus every no-go zone grown by the robot
  radius (175 mm) + 30 mm.
- Cleaned = the chosen work areas (default: all), minus the grown no-go zones. Lanes 250 mm apart, as now.
- Moving between areas only through channels (A* on the passable grid does that by itself).
- New tests: two areas joined by a channel, no lane outside the areas, a no-go zone on an area edge, eraser
  behaviour.

---

## 3. Robot firmware (M5Stack Core2 + USB Module v1.2)

Project: `IRobot/Firmware/` (PlatformIO, VS Code). The `RoombaOI` library moves to `Firmware/lib/RoombaOI`
**unchanged** (`RoombaReadout` keeps working as the laptop test bench and links the same library).

### 3.1 Stacking the USB Module on the Core2

The module plugs onto the Core2's M-Bus connector. The DIP switches choose which bus pins carry CS and INT:

| Signal | M-Bus pin | Core2 pin | Note |
|---|---|---|---|
| SCLK | 11 | **G18** | shared with the display and SD card |
| MOSI | 7 | **G23** | shared with the display and SD card |
| MISO | 9 | **G38** | shared with the display and SD card |
| CS | 22 (DIP) | **G19** | free. Not pin 20 (G33, Grove port) or 24 (G0, speaker and microphone clock) |
| INT | 2 (DIP) | **G35** | free. Not pin 26 (G34, microphone data) |
| EN | 6 | RST | the Core2's reset line |
| 3V3 / GND | 12 / 1, 3, 5 | 3V3 / GND | |
| 5V | 28 | 5V | the module's USB-A VBUS feeds the Roomba port |

This CS/INT choice comes from the M5Stack pin tables and is not tested on hardware yet. Read the DIP switch positions
from the module's print or from `SCH_USBHost_V1.2.pdf`. Also check there that VBUS on the USB-A socket really comes
from M-Bus 5V.

**Shared SPI bus.** The display and the MAX3421E use the same SPI bus from different tasks. The Arduino SPI lock keeps
their transfers apart, but the USB library releases that lock before it deselects its chip. `Max3421Link.cpp` replaces
that one function so the chip is deselected first. The display only redraws lines that changed, to keep the bus free.

**Battery bottom.** M5Stack says to remove the Core2's battery bottom when stacking modules. The battery, IMU and
microphone are in that bottom. An M5GO Bottom2 keeps them. Without an IMU the firmware uses wheel odometry only.

Software: the M5 library `M5-Max3421E-USBShield` (a fork of USB_Host_Shield_2.0), which has a **CDC-ACM** class
(`ACM`). Pins are set in the library's SPI and `USB_HOST_SHIELD` settings. This is the riskiest part, so phase 2 tests it
first: the Roomba must enumerate as CDC-ACM and stream packet 100 at 115200.

### 3.2 Memory budget (ESP32: 520 KB SRAM, 8 MB PSRAM, 16 MB flash)

| Part | RAM, roughly |
|---|---|
| Wi-Fi + lwIP | 50–70 KB |
| One TLS connection (direct `wss`) | 40–50 KB (only **one** direct controller at a time; extra viewers get a "busy" answer) |
| Server link (`ws` on the LAN, no TLS) | 10 KB |
| USB host library + OI buffers | 10 KB |
| Map + planner grid (50 mm cells, 10 × 10 m = 40 000 cells × 1 byte) + A* buffers | 40 KB + ~250 KB during planning |

Wi-Fi and USB need internal SRAM; large planner buffers can go to PSRAM. The limits below were set for a board without
PSRAM and still apply until they are measured on the Core2. The planner switches to `uint16_t`
costs and 100 mm cells when the map is larger than 6 × 6 m, and plans **one work area at a time**. The native tests
run the same code with the same limits.

### 3.3 HTTPS on the Core2 (own certificate authority)

1. Once, on the NAS: a script `deploy/certs/make-ca.sh` creates `IRobot Home CA` (root key stays on the server,
   chmod 600).
2. Install the root certificate on the phone. Android: Settings → Security → Encryption & credentials → Install
   a certificate → CA certificate. iPhone: install the profile, then Settings → General → About → Certificate Trust
   Settings → enable full trust.
3. Give the Core2 a fixed IP (a DHCP reservation in the router). The server issues the Core2's certificate for that IP
   and `irobot.local` (valid 2 years), and sends it to the Core2 over the server link. The Core2 keeps it in flash
   (NVS), with the key never leaving the Core2 or the server.
4. The Core2 serves `https://<ip>/` (a tiny status page) and `wss://<ip>/ws` (the direct link).
   - It answers CORS and Private Network Access preflights for the app's origin
     (`https://irobot.<tailnet>.ts.net`).
   - Phase 3 checks on the real phone that Chrome allows an https page on the Tailscale name to open `wss://` to a
     private IP. If not, fall back to opening the app over LAN http for driving.

```
Firmware/
  platformio.ini            env:core2 (ESP32, Arduino-ESP32 + M5Unified + M5-Max3421E-USBShield),
                            env:native (tests + laptop tool)
  lib/RoombaOI/             OIStream, Sensors, Drive, Odometry, MapData, Planner, Mission + new Recorder (eraser,
                            close-loop), Channel support, Protocol (JSON messages, ArduinoJson)
  src/main.cpp              tasks: control (core 1, every frame ~15 ms), network (core 0)
  src/link/Max3421Link.*    OILink over the MAX3421E (SPI pins §3.1) with the ACM class (115200 8N1, DTR on)
  src/net/WifiSetup.*       Wi-Fi credentials; on first boot an access point "IRobot-setup" with a captive page
  src/net/DirectServer.*    HTTPS + wss server (esp_https_server, own-CA certificate §3.3), one controller at a time
  src/net/ServerLink.*      WebSocket client to ws://<nas-lan>:5180/ws/robot with API key, reconnect with back-off
  src/store/MapStore.*      LittleFS: active map JSON + version; NVS: Wi-Fi, API key, certificate
  src/ui/Core2Ui.*          touch screen (320 × 240): USB, Wi-Fi and server state, battery, mode, last error;
                            tabs Home / Details / Tools with a STOP bar on every page; while the robot moves
                            the whole screen is the emergency stop (wheels + motors off, repeated until the wheels
                            stand still, then Passive), latched until
                            the release button is held for 1.5 s;
                            buzzer beeps on errors
  test/                     native tests (existing 13 + recorder/channel/protocol)
```

Safety (unchanged rules from RoombaReadout, now on the robot itself):
- **Safe mode only, never Full.**
- Manual drive stops when no command arrives for 300 ms, or the sensor data is older than 300 ms.
- A run stops when the robot leaves Safe mode (cliff, lifted wheel, charger) or bumps more than 12 times.
- **No-go check every frame**: if the point 60 mm ahead touches a no-go zone, back off 10 cm and skip that waypoint.
- Wi-Fi lost: manual driving stops at once, a cleaning run continues and ends with Seek Dock, and a touch on
  the screen stops everything.
- Quirks of this 965 that the code must keep handling: packet 100 has 94 data bytes; the OI goes silent while the
  robot sleeps; Reset (7) re-enumerates the USB port.

Power: as in `Roomba965-ESP32-Plan.md` §3.2. Battery → 1 A fuse → buck converter 5.0 V (≥ 1.5 A) → the USB Module's
M-Bus 5V (VBUS for the Roomba port) **and** the Core2's 5 V input (through the same M-Bus 5V pin). Measure
5.0 V before connecting. A battery on the M5 is a safety part: the 300 ms deadman runs on the M5, so if the M5 loses power
while driving, nothing sends the stop command.

### Message protocol (JSON over WebSocket; the same on the direct and the server link)

| Direction | Message | Rate / when |
|---|---|---|
| app → robot | `{"t":"hello","token":"…"}` | first message (direct link) |
| app → robot | `{"t":"drive","l":150,"r":150,"seq":812}` | 20 Hz while the joystick is held (deadman 300 ms) |
| app → robot | `{"t":"stop"}`, `{"t":"dock"}`, `{"t":"mode","m":"manual"}` | on tap |
| app → robot | `{"t":"map.start"}`, `{"t":"rec.start","kind":"boundary\|nogo\|channel"}`, `{"t":"rec.erase","on":true}`, `{"t":"rec.done"}`, `{"t":"rec.cancel"}` | mapping wizard |
| robot → app | `{"t":"tele","pose":[x,y,th],"wheels":[l,r],"bat":92,"oi":"safe","bump":0,"cliff":0,"drop":0,"run":{…},"rec":{"kind":"boundary","n":120,"closable":true}}` | 10 Hz |
| robot → app | `{"t":"rec.pts","from":118,"pts":[[x,y],…]}` | while recording (only the new points) |
| robot → app | `{"t":"rec.closed","kind":"boundary","poly":[[x,y],…]}` | on Done → the app saves it on the server |
| robot ↔ server | `hello {robotId, fw, mapVersion}`, `map.sync {map}`, `run.start {areas, motors}`, `run.status`, `run.finished {stats, trail}`, `event {level, msg}` | server link |

---

## 4. Server (`IRobot/`, copied from StockPilot's `Setup_Project.md`)

Solution layout (same shape as StockPilot, prefix `Irb`):

```
IRobot/
  AGENTS.md  CLAUDE.md  README.md  IRobot.slnx  Directory.*.props  global.json  NuGet.config  .editorconfig
  Code/Libraries/Irb.Core.Domain          Robot, Map, WorkArea, NoGoZone, Channel, CleaningRun, Schedule, Geometry (polygon rules)
  Code/Libraries/Irb.Core.Contracts       request/response records (MapResponse, WorkAreaResponse, RobotStatusResponse, …)
  Code/Libraries/Irb.Core.Application     UseCases/<Feature>/Commands|Queries/<UseCase>/, behaviors, repository interfaces,
                                          IRobotGateway (abstraction of the live robot connection), mappings
  Code/Libraries/Irb.Core.Infrastructure  DbContext, Db* entities, repositories, Quartz jobs (scheduled runs)
  Code/Server/Irb.WebApi                  controllers, SignalR RobotHub, RobotGateway (/ws/robot WebSocket endpoint +
                                          connection manager), GlobalExceptionHandler, serves the Angular build
  Code/Server/Irb.ServiceDefaults         OpenTelemetry, health checks
  Code/Server/Irb.AppHost                 Aspire: SQL container + hash-based DB rebuild + API + Angular (+ optional robot simulator)
  Code/Database/Irb.Database              SSDT tables
  Code/Tests/Irb.Core.UnitTests / Irb.Core.IntegrationTests
  Client-Web/                             Angular app (mobile)
  Firmware/                               M5 firmware (PlatformIO), see §3
  deploy/docker/                          Containerfile, compose file, release scripts (like StockPilot)
  Documentation/                          living docs + Research/ decision records (incl. this plan's decisions)
```

### Domain (rules live in the entities, as in StockPilot)

| Entity | Main fields | Rules (throw `DomainException`) |
|---|---|---|
| `Robot` | Id, Name, ApiKeyHash, FirmwareVersion, LastSeenAt, ActiveMapId, SpeedLimits | name ≤ 100; key rotated with `RotateApiKey()` |
| `Map` | Id, RobotId, Name, Version, Dock (0,0), RowVersion | `Version++` on every change to its children; deleting the active map is not allowed |
| `WorkArea` | Id, MapId, Name, Polygon (JSON), Source (driven/drawn), CleanByDefault = true | ≥ 3 corners, ≥ 0.5 m², not self-crossing |
| `NoGoZone` | Id, MapId, Name, Polygon, Source | lies at least partly inside a work area |
| `Channel` | Id, MapId, Polyline, Width = 400 mm | ends within 50 cm of two work areas |
| `CleaningRun` | Id, RobotId, MapId, MapVersion, AreaIds, StartedAt, EndedAt, Status, Distance, Bumps, Coverage %, Trail (compressed) | status flow Requested → Running → Finished/Aborted |
| `Schedule` | Id, RobotId, Days, Time (Belgian time), AreaIds, Motors, Enabled | at least one day and one area |

Polygons are stored as JSON (`NVARCHAR(MAX)`, `[[x,y],…]` in mm). Geometry checks are in `Domain/Common/Geometry`,
with unit tests.

### Use cases (Mediator v3: one folder each, with a handler, validator and tests)

| Feature | Commands | Queries | Notifications → SignalR |
|---|---|---|---|
| Robots | RegisterRobot, RenameRobot, RotateRobotApiKey, SetActiveMap | GetRobots, GetRobotStatus | RobotConnected, RobotDisconnected, RobotTelemetryReceived (throttled 5 Hz) |
| Maps | CreateMap, RenameMap, DeleteMap | GetMaps, GetMap (with areas, zones, channels) | MapChanged (→ `map.sync` to the robot) |
| WorkAreas / NoGoZones / Channels | Add…, Update… (rename, edit corners), Delete… | (part of GetMap) | MapChanged |
| Runs | StartCleaningRun, StopCleaningRun, RecordRunFinished (from the robot) | GetRuns (grid), GetRun (with trail) | RunStatusChanged |
| Remote (relay) | SendDriveCommand, SeekDock, StopRobot | — | — |
| Schedules | CreateSchedule, UpdateSchedule, DeleteSchedule | GetSchedules | — |

- `IRobotGateway` (interface in Application, implementation in WebApi) sends messages to the connected robot.
  Handlers never touch WebSockets. "Robot not connected" becomes a `DomainException` → 400 with a clear message.
- The robot WebSocket endpoint is a plain ASP.NET Core WebSocket (`/ws/robot`), not SignalR, because a SignalR client
  on an ESP32 is clumsy. Incoming messages are turned into mediator notifications or commands.
- Live telemetry is kept in memory (`RobotStateCache`, singleton) and not written to the database at 10 Hz. Only run
  results and events are stored.
- Quartz job `StartScheduledRunsJob` (every minute, `0 * * * * ?`) sends `StartCleaningRun` for due schedules.
- Aspire extra: an optional **robot simulator** resource (`Firmware` `env:native` built as a console app that talks the
  protocol), so app and server can be developed without the real robot.

---

## 5. Angular app (`Client-Web/`, mobile first, StockPilot standards)

Same stack and rules as `StockPilot/Client-Web/AGENTS.md`: Angular 22, standalone + OnPush, `inject()`, SignalStore +
Events (components dispatch, reducers change state, event handlers call the API or the robot link), `withApiErrors()`,
Optimus UI + Tailwind, Vitest, Playwright.

```
src/app/core/
  api/                 API_BASE_URL, ProblemDetails, describeHttpError
  realtime/            robot-hub.ts (SignalR transport) + robot-hub-bridge.ts → robotHubEvents
  robot-link/          robot-link.ts: direct WebSocket or relay, picked automatically; robot-link-bridge.ts turns
                       every robot message into robotLinkEvents (telemetryReceived, recordedPointsReceived,
                       recordingClosed, linkStateChanged). Stores listen to events, never to the socket (same rule
                       as NotificationsHubBridge).
  layout/              mobile shell: top bar (robot name, link state, battery), bottom tab bar, full-screen pages
  state/               withApiErrors
features/
  remote/              joystick page: big touch joystick (pointer events), speed slider, STOP button, dock button,
                       live bumper/cliff indicators. remote-page-store sends `drive` at 20 Hz while held.
  mapping/             Create-map wizard (§2): live map canvas, joystick, Reached starting point / Eraser (hold) /
                       Done / Add more (Boundary, Off-limit island, Channel) / Save
  maps/                map list + map editor: pinch-zoom canvas, tap an area to rename or delete, draw no-go
                       rectangles and polygons with a finger, tick the areas to clean
  runs/                start cleaning (pick areas, brushes on/off), live progress on the map, history list + detail
  schedules/           weekly schedule list + editor
  robot/               status (battery, OI mode, firmware, last seen), settings (name, speed limits, API key, Wi-Fi help)
```

- **Mobile.** Built for one hand: bottom tab bar (Remote · Map · Clean · History · More), buttons at least 48 px, the
  joystick in the thumb zone, no hover-only actions. The screen stays on while driving (Wake Lock API).
- **Map canvas.** One `irb-map-canvas` component (canvas 2D, pinch zoom and pan, dock at the origin). It draws work
  areas (green), no-go zones (red, hatched), channels (dashed), the live path, the plan and the robot.
- **PWA.** Manifest + service worker when served over https (Tailscale); on the LAN over http it is a home-screen
  shortcut (decision 5).
- Text on screen is short and plain, in the spirit of StockPilot's "for dummies" rule, with an (i) button for
  background.

---

## 6. Phases

| Phase | Result | Done when |
|---|---|---|
| **0** | Decisions §0 written in `Documentation/Research/`; buck converter, fuse; module schematic checked (VBUS, EN) | Pin table §3.1 confirmed |
| **1** | Repository skeleton via StockPilot `Setup_Project.md` (prefix `Irb`), `Robots` module as the worked example instead of `Samples` | CI green, AppHost starts SQL + API + Angular |
| **2** | **Firmware spike**: Core2 + USB Module ↔ Roomba over CDC-ACM (beep, packet 100 stream, drive 1 m); `RoombaOI` moved to `Firmware/lib`; memory check | Sensor frames on the Core2's screen; at least 120 KB heap free with Wi-Fi on; 13 native tests still green |
| **3** | Direct link: own CA + HTTPS/wss server on the Core2 + Angular **Remote** page (joystick) + status | Driving from the phone over `wss`; wheels stop within 300 ms when the app closes; PNA check from the Tailscale origin done |
| **4** | **Mapping**: recorder (boundary, no-go, channel, eraser, close-loop) + planner with channels + Angular wizard + Maps API/DB; app saves recorded areas on the server | Map of two rooms with a channel and a no-go zone stored on the server |
| **5** | Server link: M5 ↔ `/ws/robot`, RobotGateway, map sync by version, SignalR telemetry, robot simulator in Aspire | Map edits on the phone reach the robot within 2 s |
| **6** | **Cleaning runs** from the app and schedules (Quartz), live progress, history with trail and coverage | Scheduled run cleans the chosen areas and docks; the run is in the history |
| **7** | Remote control through the server (relay), PWA polish, deployment to the NAS (Docker), docs | Driving over Tailscale works; release pipeline deploys |

---

## 7. Tests

- **Firmware**, `pio test -e native`: the existing parser, decoder, banner, drive limits, odometry, map JSON, planner
  and simulated run tests, plus recorder (close-loop, eraser), channels and the protocol encode/decode. The simulator
  run must never touch a no-go zone and must cover at least 95 % of the work area.
- **Server** (StockPilot rules): every use case gets a handler unit test, a validator test and one integration test.
  Domain tests cover the polygon rules (self-crossing, area, no-go inside area, channel ends). Integration tests use
  Testcontainers SQL Server, and the robot WebSocket is tested through `WebApplicationFactory` with a fake robot client.
- **Angular**: Vitest store specs (dispatch events, assert signals and HTTP calls; robot-link faked with a Subject).
  Playwright e2e against the AppHost with the robot simulator: drive, record a square area, save, start a run.
- **On the real robot, per phase**: the checklists from `Roomba965-ESP32-Plan.md` §5/§6. Odometry drift test: drive a
  1 × 1 m square and end less than 10 cm off; if not, tune the wheelbase and mm-per-count.

## 8. Risks

| Risk | Mitigation |
|---|---|
| The MAX3421E ACM driver does not enumerate the Roomba (unusual descriptors) | Phase 2 spike before anything else; read the device descriptors with the library's `USB_desc` example; fall back to the generic `ACM` class with a custom config, or an M5 CoreS3 (native USB host) stacked on the same module-free setup |
| Internal SRAM of the ESP32 with TLS + planner | One TLS client only, uint16 A* and per-area planning (§3.2); heap watermark on the Core2's screen; if still too tight: plan on the server (C# port of the planner) and send only waypoints |
| Odometry drift on long runs | Every run starts at the dock; short lanes; use the Core2's **IMU (BMI270, in the battery bottom)** gyro for heading (phase 6); later UWB (`Roomba965-ESP32-Plan.md` phase 4) |
| Chrome blocks `wss://` from the Tailscale page to the Core2's private IP (Private Network Access) | The Core2 answers the PNA preflight; if Chrome still refuses, use the app over LAN http for driving, or the relay |
| The module or USB cable comes loose while the robot drives | Screw the stack together, strain relief on the cable, holder under the top cover |
| The M5 loses power while the robot drives | Keep a battery on the M5 (M5GO Bottom2 or the module's battery socket) |
| Wi-Fi drop during manual driving | Deadman timeouts on the M5 (300 ms), not in the app |
| Robot sleeps and the OI goes silent | Firmware detects the silence and shows "robot asleep: put it on the dock / press CLEAN" in the app |
