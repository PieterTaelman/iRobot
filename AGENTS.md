# AGENTS.md — IRobot

Single source of truth for AI assistants working on **IRobot** (prefix `Irb`, Angular selector `irb-`).
For frontend-only details, also read `Client-Web/AGENTS.md`.

## Tech stack

- **Backend**: .NET 10 (`net10.0`), C# latest, Clean Architecture, `martinothamar/Mediator` v3 (source-generated CQRS),
  FluentValidation 12, EF Core 10 + SQL Server (SSDT `.sqlproj` is the schema source of truth; no EF migrations),
  Quartz.NET 4 (SQL Server job store), SignalR (`/hubs/robot`), OpenTelemetry, Scalar/OpenAPI, Aspire 13.6 (local dev).
- **Frontend (`Client-Web/`)**: Angular 22, standalone + OnPush, zoneless + Signals, NgRx SignalStore + Events
  (`withEventHandlers`), Optimus UI (`@openng/optimus-ui`) + Tailwind CSS 4, SignalR, Vitest, Playwright, ESLint 9,
  Prettier.
- **Firmware (`Firmware/`)**: PlatformIO, M5Stack Core2 v1.3 (ESP32, 8 MB PSRAM, 16 MB flash) + M5 USB Module v1.2 (MAX3421E SPI USB host,
  CDC-ACM), shared C++17 `RoombaOI` library (`Firmware/lib/RoombaOI`) tested natively with `pio test -e native`.

## Reference documentation

| Doc | Purpose |
|---|---|
| `IRobot-Plan.md` | 8-phase roadmap across firmware, server and mobile app |
| `Documentation/README.md` | Index of living docs |
| `Documentation/Robots/README.md` | Worked-example module (entity, use cases, DB schema, UI, job) |
| `Documentation/Deployment/README.md` | Production on the NAS: Docker, Azure Pipelines, Tailscale |
| `Documentation/Research/` | Dated decision records (never edited after creation) |

## Solution layout

```
Code/
  Libraries/Irb.Core.Domain          Entities, value objects, domain rules (zero dependencies)
  Libraries/Irb.Core.Contracts       Sealed request/response records (zero dependencies)
  Libraries/Irb.Core.Application     Use cases, behaviors, repository interfaces, mappings
  Libraries/Irb.Core.Infrastructure  DbContext, Db* entities, EF configs, repositories, Quartz jobs
  Server/Irb.WebApi                  Composition root, controllers, RobotHub, GlobalExceptionHandler
  Server/Irb.ServiceDefaults         OpenTelemetry, health checks, resilience, service discovery
  Server/Irb.AppHost                 Aspire orchestrator + hash-based DB rebuild
  Database/Irb.Database              SSDT .sqlproj + dbo/Tables/*.sql + Seed/Seed.sql + Scripts_Core.txt
  Tests/Irb.Core.UnitTests           MSTest + Shouldly + Moq (no DB/HTTP/FS)
  Tests/Irb.Core.IntegrationTests    MSTest + WebApplicationFactory + Testcontainers SQL Server
Client-Web/                          Mobile-first Angular 22 app
Firmware/                            PlatformIO ESP32 firmware + lib/RoombaOI + native tests
deploy/docker/                       Containerfile, compose file and release scripts for the NAS (production)
azure-pipelines/                     build.yml + release.yml (Azure DevOps; PR checks stay in GitHub Actions)
```

## Build & test commands

```bash
dotnet restore IRobot.slnx
dotnet build IRobot.slnx -c Release --no-restore
dotnet test --project Code/Tests/Irb.Core.UnitTests/Irb.Core.UnitTests.csproj
dotnet test --project Code/Tests/Irb.Core.IntegrationTests/Irb.Core.IntegrationTests.csproj
cd Client-Web && npm run lint && npm run format:check && npm test && npm run build
cd Firmware && pio test -e native && pio run -e core2
```

## Gotchas

- Never build `Irb.Database.sqlproj` with `dotnet build`; keep `<Build Project="false" />` in `IRobot.slnx`.
- Reference `Mediator.SourceGenerator` **only** in `Irb.WebApi`.
- Mediator handlers, behaviors and notification handlers must be `public sealed`.
- `TreatWarningsAsErrors=true` and `NuGetAuditMode=all` are on globally.
- All NuGet package versions live in `Directory.Packages.props` (Central Package Management).
- Hash-based schema rebuild drops all tables and re-runs `Seed/Seed.sql` when any script in `Scripts_Core.txt` changes.
- Connect SSMS to `127.0.0.1,14331` (not `localhost`).
- Raise `kFirmwareVersion` in `Firmware/src/main.cpp` with every firmware change; the app only offers higher versions.
- Firmware safety rule: **Safe mode only, never Full mode** (`OI::Safe = 131`). Deadman timeout 300 ms lives on the M5.

## C# conventions

- File-scoped namespaces, primary constructors, sealed classes by default, records for contracts and messages.
- `TimeProvider.GetUtcNow()` (never `DateTime.Now`).
- `ValueTask` in Mediator v3 handlers, pass `CancellationToken` through every async call.
- Validators check input shape only; domain invariants live in `Irb.Core.Domain` entities and throw `DomainException`.
- Optimistic concurrency via SQL `ROWVERSION` exposed as base64 string in contracts.
- Short, plain comments explaining *why* for a junior developer.

## Testing

- Every new use case gets a handler unit test, a validator unit test, and one integration test.
- Firmware changes must keep all `pio test -e native` tests green.

## Skills routing table

| Task involves | Skill |
|---|---|
| Backend endpoint, command, query, handler, validator, entity, repository | `.github/skills/irb-architecture/SKILL.md` |
| SQL table, column, index, FK, seed, EF config, mapper | `.github/skills/irb-database-table/SKILL.md` |
| Backend unit tests (MSTest, Shouldly, Moq) | `.github/skills/irb-unit-test/SKILL.md` |
| Backend integration tests (Testcontainers, WebApplicationFactory) | `.github/skills/irb-integration-test/SKILL.md` |
| Quartz background jobs | `.github/skills/irb-background-job/SKILL.md` |
| Angular feature, store, Optimus UI, Vitest, Playwright | `.github/skills/angular-development/SKILL.md` |
| Living docs or decision records | `.github/skills/technical-documentation/SKILL.md` |
| Writing a new skill | `.github/skills/make-skill-template/SKILL.md` |

## Commit & PR standards

- Conventional Commits: `type(scope): description` (lowercase, imperative, ≤100 chars).
- Types: `feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`.
- Update living docs in `Documentation/` in the same change whenever documented behavior changes.
