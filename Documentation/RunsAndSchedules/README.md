# Cleaning Runs & Schedules (Phase 6)

- **Tables**: `dbo.CleaningRun` (no cascade FK to `Map` to keep run history and avoid SQL Server multiple cascade paths) and `dbo.Schedule`.
- **Run lifecycle**: `Requested → Running → Finished / Aborted` (or `Requested → Aborted`). Starting a run syncs the active map and sends `run.start` through `IRobotGateway` (fails with HTTP 400 when offline).
- **Schedules**: Weekly schedules stored with `DaysMask` (`1 << (int)DayOfWeek`) and `TimeOfDay` in Belgian time (`Europe/Brussels`). `StartScheduledRunsJob` runs every minute (`0 * * * * ?`) via Quartz.NET and dispatches `RunDueSchedulesCommand`.
- **Endpoints**: `/api/v1/runs` (`GET`, `GET /{id}`, `POST`, `POST /{id}/stop`) and `/api/v1/schedules` (`GET`, `POST`, `PUT /{id}`, `DELETE /{id}`).
