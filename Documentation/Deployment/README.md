# Deployment: UGREEN NAS with Docker, released by Azure Pipelines

How IRobot runs in production, next to StockPilot on the same NAS. Decision record:
[2026-12-22 hosting](../Research/2026-12-22-hosting-nas-docker.md), with the
[separate Azure DevOps project](../Research/2026-12-22-separate-azure-devops-project.md). The files live in
[`deploy/docker/`](../../deploy/docker/) and [`azure-pipelines/`](../../azure-pipelines/).

## Overview

| Part | IRobot | StockPilot (for comparison) |
|---|---|---|
| Folder on the NAS | `/volume1/docker/irobot` | `/volume1/docker/stockpilot` |
| Compose project | `irobot` | `stockpilot` |
| Containers | `irobot-tailscale`, `irobot-sql`, `irobot-api` | `stockpilot-…` |
| Web address | `https://irobot.<tailnet>.ts.net` | `https://stockpilot.<tailnet>.ts.net` |
| SQL Server on the NAS itself | `127.0.0.1:14331` | `127.0.0.1:14330` |
| Port on the home network | `5180`, robot only | none |
| Azure DevOps project | `IRobot-Project` | `StockPilot` |
| Environment (agent on the NAS) | `irobot-prod`, tag `nas` | `stockpilot-prod`, tag `nas` |
| Pipelines | IRobot-Build, IRobot-Release | StockPilot-Build, StockPilot-Release |

The app has no login: whoever can open the web address can drive the robot. That is why it is only on Tailscale.
Port 5180 answers only `/ws/robot`, where the Core2 must send its API key. Never forward it on the router.

There must be **exactly one** API container: it runs the Quartz scheduler and holds the robot connection.

```
push to main ──► IRobot-Build (Microsoft-hosted)              ──► IRobot-Release (agent on the NAS)
                 ├─ Version: GitVersion                            └─ release.sh: load image → compose file →
                 ├─ Tests: unit + integration                         SQL Server + Tailscale → SqlPackage publish →
                 ├─ Image: irobot-image.tar.gz → 'release'            new API container → /health/ready
                 └─ Database: dacpac (Windows) → 'database'
```

Changes to only firmware or documentation do not start a build.

## One-time setup

Do these in order. Without step 2 the first release stops with "Missing …".

### 1. Tailscale key

In the [Tailscale console](https://login.tailscale.com/admin/settings/keys): **Generate auth key**, turn on **Tags**
and pick `tag:server` (it exists already for StockPilot). A one-time key is enough. Machines with a tag do not have to
log in again later. MagicDNS and HTTPS certificates are already on for this tailnet because StockPilot uses them.

If the access rules name StockPilot only, also allow your devices to reach `tag:server` on port 443.

### 2. Secrets on the NAS

Over SSH, as the user that runs the Azure DevOps agent (it must be able to write in the folder):

```bash
mkdir -p /volume1/docker/irobot && cd /volume1/docker/irobot
read -rsp 'Tailscale auth key: ' TS_KEY; echo
SA="Irb1-$(openssl rand -hex 16)"
printf 'MSSQL_SA_PASSWORD=%s\n' "$SA" > sql.env
printf 'ConnectionStrings__IRobotDatabase=Server=sql,1433;Database=IRobotDatabase;User Id=sa;Password=%s;TrustServerCertificate=True\nJobs__Enabled=true\n' "$SA" > api.env
printf 'TS_AUTHKEY=%s\n' "$TS_KEY" > tailscale.env
chmod 600 *.env
```

The release copies the compose file and the Tailscale config to this folder; the `.env` files are never touched.

### 3. Azure DevOps project and agent

IRobot has its own project, separate from StockPilot. An agent registered in an environment belongs to one project, so
the NAS gets a second agent next to the one of StockPilot.

1. In the organisation `projectstaelmanpieter`: **New project** → name `IRobot-Project`, visibility Private.
2. In that project: Pipelines → Environments → **New environment** → name `irobot-prod`, resource **Virtual machines**
   → Generic provider, Linux → copy the registration script. It holds a temporary token, so do not save or share it.
3. In the copied script, change the folder name `azagent` to `azagent-irobot`, so it cannot touch the StockPilot agent.
   Run it on the NAS as the same user as the StockPilot agent (not root). Answer the tags question with `nas`.
4. The environment now shows the NAS with tag `nas`. The StockPilot agent and its environment stay as they are.

### 4. Pipelines

In **IRobot-Project**:

1. Pipelines → New pipeline → GitHub → `PieterTaelman/iRobot` → Existing YAML file → `/azure-pipelines/build.yml`.
   Save it and rename it to **IRobot-Build** (the release refers to that name).
2. The same with `/azure-pipelines/release.yml`; rename it to **IRobot-Release**.
3. Run IRobot-Build on `main`. IRobot-Release starts by itself afterwards. The first time it waits: press **Permit**
   for the `irobot-prod` environment and the IRobot-Build pipeline.

### 5. Check

- `https://irobot.<tailnet>.ts.net` opens the app on a device with Tailscale. The first time can take a moment while
  the certificate is made. If the console shows the machine as `irobot-1`, an older machine has the name: remove that
  one and rename this one to `irobot`.
- In the app, make a new API key for the robot. In the Core2 setup page enter the NAS's home network IP, port `5180`
  and that key. Give the NAS a fixed IP in the router.

## Rollback

The five newest versions stay on the NAS.

```bash
docker images localhost/irobot                                   # find the previous version
docker tag localhost/irobot:<version> localhost/irobot:latest
cd /volume1/docker/irobot && docker compose up -d --force-recreate --no-deps api
```

A schema change is not rolled back; that needs a restore of the backup.

## Day-to-day

| Task | Command (on the NAS) |
|---|---|
| Status | `docker ps --filter name=irobot` |
| API logs | `docker logs -f irobot-api` |
| Tailscale logs | `docker logs -f irobot-tailscale` |
| Restart the app | `docker restart irobot-api` |
| SSMS from Windows | `ssh -L 14331:127.0.0.1:14331 <user>@<nas>`, then SSMS on `127.0.0.1,14331`, user `sa` |

Backup, written to `/volume1/docker/irobot/IRobot.bak`:

```bash
docker exec irobot-sql bash -c '/opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -P "$MSSQL_SA_PASSWORD" \
  -Q "BACKUP DATABASE IRobotDatabase TO DISK = N'"'"'/var/opt/mssql/IRobot.bak'"'"' WITH INIT"'
docker cp irobot-sql:/var/opt/mssql/IRobot.bak /volume1/docker/irobot/
```

## Gotchas

- The API shares the network of `irobot-tailscale`. After that container is recreated, recreate the API too:
  `docker compose up -d --force-recreate api`. A release does this by itself.
- SqlPackage stops when a schema change could lose data. Reshape the data by hand first, or add a before-publish script
  as StockPilot has.
- The seed (sample robot, map and work area) runs only while the database has no robot.
- Changing `MSSQL_SA_PASSWORD` in `sql.env` later does not change the password inside an existing database volume.
