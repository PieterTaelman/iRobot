# Robot Gateway & Live Relay (Phases 3, 5 & 7)

Two paths to the Roomba 965:

1. **Direct** (`wss://<directHost>/ws`): Lowest-latency path on home Wi-Fi using the private CA in `deploy/certs/`. Single active controller enforced on the M5Stack Core2.
2. **Relay** (`SignalR /hubs/robot` ↔ `Irb.WebApi` ↔ `/ws/robot`): Automatic fallback in `RobotLink` when outside the home LAN (Tailscale).

- **`/ws/robot`**: Plain ASP.NET Core WebSocket endpoint (`RobotWebSocketEndpoint`). First message must be `hello` with `apiKey` (verified against `Robot.ApiKeyHash`). Auto-pushes `map.sync` when the robot reports an outdated `mapVersion`.
- **Robot screen**: the Core2 sends the shapes on its display as a `screen` message (at most 2 per second, and every 5 seconds without a change). The server passes it on as `robotScreen` on `/hubs/robot` and keeps nothing. The robot page draws it, view only.
- **Robot sleep**: the Core2 decides when the robot stays awake (see `Firmware/README.md`). `PUT /api/v1/robots/{id}/remote/sleep` and the hub method `SetSleepSettings` pass the settings on as `sleep.set`. The Core2 stores them and reports them in its telemetry (`sleep`); the server keeps nothing. The app changes them on `/settings`.
- **Firmware updates**: `/api/v1/robots/{id}/firmware` passes an update from the app on to the update page of the Core2 (`POST http://<Core2>/update`). `RobotFirmwareClient` first tries the address the robot connects from and then `Robot.DirectHost`, because the container cannot look up `irobot.local`. The browser signs the update with the update password, the Core2 checks the signature, and the server never asks for the password. The Core2 keeps the last word: it refuses while the robot moves, and goes back to the previous version when the new one fails. Not available when a TLS certificate is stored on the Core2.
- **Home network port**: `RobotGateway:LanPort` (5180 in the container image) answers only `/ws/robot`; `RobotLanPortMiddleware` returns 404 for everything else, because the app has no login. The port itself is opened by `ASPNETCORE_HTTP_PORTS`.
- **Live cache**: `InMemoryRobotStateCache` stores latest telemetry in memory and throttles SignalR broadcasts to ≤ 5 Hz.
- **Remote API**: `/api/v1/robots/{id}/remote/{drive,stop,dock,mapping}` and matching SignalR hub methods. Wheel speeds are clamped to `Robot.MaxDriveSpeedMmPerSec`.
- **Direct pairing token & preferences**: Stored client-side in `/settings` (`AppSettingsStore`, `localStorage` key `irb.settings.v1`) and synced automatically into `RobotLink` via `ActiveRobotSession`.
- **Manual controller**: Full-screen dual single-axis proportional joysticks (`DualJoystick`: left vertical Front/Back controls speed, right horizontal Left/Right steers with zero-turn spin when centered; keyboard `WASD`/Arrows/`Space`).
- **Simulator**: `Code/Server/Irb.RobotSimulator` (opt-in in `AppHost.cs` via `RobotSimulator:Enabled=true`). Reads from the `RobotSimulator` configuration section (`appsettings.json`, `appsettings.{Environment}.json`, user-secrets, or `RobotSimulator__*` environment variables).
