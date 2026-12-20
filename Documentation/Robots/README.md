# Robots module

Worked-example module for IRobot (replaces the template's `Samples` module). Manages registered Roomba robots, their
API keys for the `/ws/robot` link, drive speed limits, direct LAN host, active map link and live connectivity status.

## Use cases

| HTTP | Mediator message | Purpose |
|---|---|---|
| `GET /api/v1/robots` | `GetRobotsQuery` | Paged, sorted, searchable grid of robots |
| `GET /api/v1/robots/{id}` | `GetRobotByIdQuery` | Full details for one robot |
| `POST /api/v1/robots` | `RegisterRobotCommand` | Register a new robot and return its one-time plaintext API key |
| `PUT /api/v1/robots/{id}` | `UpdateRobotCommand` | Rename robot, update speed limits and direct host (RowVersion concurrency check) |
| `POST /api/v1/robots/{id}/rotate-api-key` | `RotateRobotApiKeyCommand` | Generate a new API key, store its SHA-256 hash, return plaintext once |
| `PUT /api/v1/robots/{id}/active-map` | `SetActiveMapCommand` | Point the robot at its active map (nullable to clear) |
| `DELETE /api/v1/robots/{id}` | `DeleteRobotCommand` | Delete a robot |

Every write publishes `RobotChangedNotification(RobotId, Kind)`, which `RobotChangedSignalRHandler` forwards to
SignalR hub `/hubs/robot` as event `robotChanged`.

## Domain model

```mermaid
classDiagram
    class Robot {
        +Guid Id
        +string Name
        +string ApiKeyHash
        +string? FirmwareVersion
        +DateTimeOffset? LastSeenAt
        +Guid? ActiveMapId
        +string? DirectHost
        +int MaxDriveSpeedMmPerSec
        +int MaxRecordSpeedMmPerSec
        +DateTimeOffset CreatedAt
        +string CreatedBy
        +DateTimeOffset? ModifiedAt
        +string? ModifiedBy
        +byte[] RowVersion
        +Register(...) Robot
        +Update(...) void
        +RotateApiKey(...) void
        +SetActiveMap(...) void
        +MarkSeen(...) void
    }
```

### Business rules (enforced in `Irb.Core.Domain.Robots.Robot`)

- `Name`: required, trimmed, max 100 characters (`Robot.NameMaxLength`).
- `DirectHost`: optional, trimmed, blank → `null`, max 255 characters (`Robot.DirectHostMaxLength`).
- `FirmwareVersion`: optional, trimmed, blank → `null`, max 50 characters (`Robot.FirmwareVersionMaxLength`).
- `MaxDriveSpeedMmPerSec`: between 50 and 300 mm/s (`Robot.MinSpeedMmPerSec`..`Robot.MaxDriveSpeedLimit`).
- `MaxRecordSpeedMmPerSec`: between 50 and 200 mm/s (`Robot.MinSpeedMmPerSec`..`Robot.MaxRecordSpeedLimit`) and never
  greater than `MaxDriveSpeedMmPerSec`.
- `ApiKeyHash`: required SHA-256 hex digest (64 chars); plaintext keys are never persisted.

## Database schema (`dbo.Robot`)

| Column | Type | Notes |
|---|---|---|
| `Id` | `UNIQUEIDENTIFIER` | `PK_Robot`, generated via `Guid.CreateVersion7()` in domain |
| `Name` | `NVARCHAR(100)` | `NOT NULL`, indexed `IX_Robot_Name` |
| `ApiKeyHash` | `NVARCHAR(64)` | `NOT NULL`, SHA-256 hex |
| `FirmwareVersion` | `NVARCHAR(50)` | `NULL` |
| `LastSeenAt` | `DATETIMEOFFSET(7)` | `NULL` |
| `ActiveMapId` | `UNIQUEIDENTIFIER` | `NULL` (FK added in Phase 4 when `dbo.Map` is created) |
| `DirectHost` | `NVARCHAR(255)` | `NULL` (e.g. `irobot.local` or fixed IP) |
| `MaxDriveSpeedMmPerSec` | `INT` | `NOT NULL`, default 250 |
| `MaxRecordSpeedMmPerSec` | `INT` | `NOT NULL`, default 150 |
| `CreatedAt` / `CreatedBy` | `DATETIMEOFFSET(7)` / `NVARCHAR(100)` | Audit |
| `ModifiedAt` / `ModifiedBy` | `DATETIMEOFFSET(7)` / `NVARCHAR(100)` | Audit |
| `RowVersion` | `ROWVERSION` | Optimistic concurrency (base64 in contracts) |

## Background job

`RobotStatusAuditJob` runs hourly (Belgian time, `CronTriggerMisfireInstruction.DoNothing`) and dispatches
`LogRobotCountCommand` to log how many robots are registered and recently seen. Proves the Quartz SQL Server job store
(`dbo.QRTZ_*`) end-to-end.

## Frontend (`Client-Web/`)

- Mobile-first shell (`irb-shell`): top bar (active robot name, SignalR connection status) + bottom tab bar
  (Remote · Map · Clean · History · Robots).
- `features/robots`: `RobotsStore` (NgRx SignalStore + Events + `withApiErrors()`), list view with search and live
  SignalR reload on `robotChanged`, detail view for registering/updating a robot and rotating its API key.
