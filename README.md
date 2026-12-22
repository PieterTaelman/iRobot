# IRobot

Custom control for a Roomba 965: M5Stack Core2 + M5 USB Module v1.2 firmware (PlatformIO), a .NET 10 home server
(Clean Architecture, Mediator v3, SQL Server SSDT, Aspire 13.6) and a mobile-first Angular 22 app (NgRx SignalStore +
Events, Optimus UI, Tailwind 4, SignalR).

See [IRobot-Plan.md](IRobot-Plan.md) for the full 8-phase roadmap and [Documentation/README.md](Documentation/README.md)
for living architecture docs and decision records.

## Getting started (Server & Web)

### Prerequisites

- .NET 10 SDK (`10.0.100+`)
- Node.js 24+ (npm 11+)
- Docker Desktop (for SQL Server and Mailpit containers in Aspire and Testcontainers)
- HTTPS dev cert trusted once: `dotnet dev-certs https --trust`
- Visual Studio + SSDT only if you want to build `Code/Database/Irb.Database/Irb.Database.sqlproj`
- PlatformIO Core 6+ (and MinGW-w64 `g++` on PATH on Windows) for `Firmware/`

### Local development with Aspire

1. Set a strong SQL Server password once:
   ```bash
   dotnet user-secrets set "Parameters:sql-password" "<strong password>" --project Code/Server/Irb.AppHost
   ```
2. Install frontend packages once:
   ```bash
   cd Client-Web && npm install
   ```
3. Start the stack:
   ```bash
   dotnet run --project Code/Server/Irb.AppHost
   ```

| Service | Local URL |
|---|---|
| Angular app | http://localhost:3000 |
| Web API + Scalar docs | https://localhost:7101 / https://localhost:7101/scalar |
| SQL Server (SSMS: use IP, not `localhost`) | `127.0.0.1,14331` |
| Mailpit & dbx | Links shown in the Aspire dashboard |

### Database rebuild & seed

The AppHost hashes `Code/Database/Scripts_Core.txt` + every listed table script. Whenever the schema changes, it drops
all user tables and recreates them, then runs `Code/Database/Irb.Database/Seed/Seed.sql` (idempotent `MERGE`). Use the
**Rebuild database** or **Run seed script** commands in the Aspire dashboard at any time.

### Build & test commands

```bash
# Backend
dotnet build IRobot.slnx
dotnet test --project Code/Tests/Irb.Core.UnitTests/Irb.Core.UnitTests.csproj
dotnet test --project Code/Tests/Irb.Core.IntegrationTests/Irb.Core.IntegrationTests.csproj

# Frontend
cd Client-Web
npm run lint
npm run format:check
npm test
npm run build

# Firmware (PlatformIO)
cd Firmware
pio test -e native
pio run -e core2
```

## Deployment

Runs with Docker on the NAS, released by Azure Pipelines and reachable over Tailscale only:
[Documentation/Deployment/README.md](Documentation/Deployment/README.md).

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs GitVersion, .NET build/unit/integration tests, Angular
lint/format/test/build, and PlatformIO firmware tests (`pio test -e native` + `pio run -e core2`).
