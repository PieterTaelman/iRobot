# Deployment: UGREEN NAS with Docker, released by Azure Pipelines

How IRobot runs in production. Decision record:
[2026-12-22 hosting](../Research/2026-12-22-hosting-nas-docker.md), with the
[separate Azure DevOps project](../Research/2026-12-22-separate-azure-devops-project.md). The files live in
[`deploy/docker/`](../../deploy/docker/) and [`azure-pipelines/`](../../azure-pipelines/).

## Overview

| Part | Value |
|---|---|
| Folder on the NAS | `/volume1/docker/irobot` |
| Compose project | `irobot` |
| Containers | `irobot-tailscale`, `irobot-sql`, `irobot-api` |
| Web address | `https://irobot.<tailnet>.ts.net` |
| SQL Server on the NAS itself | `127.0.0.1:14331` |
| Port on the home network | `5180`, robot only |
| Azure DevOps project | `IRobot-Project` |
| Environment (agent on the NAS) | `irobot-prod`, tag `nas` |
| Pipelines | IRobot-Build, IRobot-Release |

The app has no login: whoever can open the web address can drive the robot. That is why it is only on Tailscale.
Port 5180 answers only `/ws/robot`, where the Core2 must send its API key. Never forward it on the router.

There must be **exactly one** API container: it runs the Quartz scheduler and holds the robot connection.

```
push to main ──► IRobot-Build (Microsoft-hosted)              ──► IRobot-Release (agent on the NAS)
                 ├─ Version: GitVersion                            └─ release.sh: load image → compose file →
                 ├─ Tests: unit + integration                         SQL Server + Tailscale → SqlPackage publish →
                 ├─ Image: firmware + app → 'release'                 new API container → /health/ready
                 └─ Database: dacpac (Windows) → 'database'
```

Changes to only documentation do not start a build. The image also holds the latest robot firmware, see
[step 5](#5-robot-updates-in-the-app). A release never installs it on the M5Stack: you do that in the app.

## One-time setup

Do these in order. Without step 2 the first release stops with "Missing …".

### 1. Tailscale key

In the [Tailscale console](https://login.tailscale.com/admin/settings/keys): **Generate auth key**, turn on **Tags**
and pick `tag:server`. A one-time key is enough. Machines with a tag do not have to log in again later.

Check that MagicDNS and HTTPS certificates are on (console → **DNS**), and that the access rules let your devices reach
`tag:server` on port 443.

### 2. Secrets on the NAS

Over SSH, with your own NAS account:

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

IRobot has its own project and its own agent on the NAS. An agent registered in an environment belongs to one project,
so an agent of another project cannot be reused.

1. In the organisation `projectstaelmanpieter`: **New project** → name `IRobot-Project`, visibility Private.
2. In that project: Pipelines → Environments → **New environment** → name `irobot-prod`, resource **None**.
3. Open `irobot-prod` → **Add resource** → Virtual machines → Generic provider, Linux → copy the registration script.
   It holds a temporary token, so do not save or share it.
4. Run it on the NAS over SSH with your own account, **not** with `sudo` in front: the agent's `config.sh` refuses that.
   First put the script in a temporary file: run the block below, paste the script, press Enter and then Ctrl+D.

   ```bash
   cd /volume1/docker
   F=$(mktemp) && cat > "$F"
   ```

   Then adapt it and check the result. It must show four lines: `azagent-irobot`, `--agent irobot-nas`,
   `--environmentname "irobot-prod"` and `svc.sh install root`.

   ```bash
   sed -i 's/azagent/azagent-irobot/g; s/\$HOSTNAME/irobot-nas/g; s/svc\.sh install/svc.sh install root/g' "$F"
   grep -oE 'azagent-irobot|--agent [^ ]+|--environmentname [^ ]+|svc\.sh install root' "$F" | sort -u
   ```

   Run it and remove the file with the token. Answer the tags question with `Y` and then `nas`.

   ```bash
   bash "$F"; rm -f "$F"
   ```

   - The own folder and agent name keep this agent apart from any other agent on the NAS.
   - The service runs as `root`, because only root may use Docker on this NAS and `svc.sh` cannot handle an account name
     with a space. So whoever can change `main` or the pipelines can run commands as root on the NAS.
5. The environment now shows the NAS with tag `nas`.

### 4. Pipelines

In **IRobot-Project**:

1. Pipelines → New pipeline → GitHub → `PieterTaelman/iRobot` → Existing YAML file → `/azure-pipelines/build.yml`.
   Save it and rename it to **IRobot-Build** (the release refers to that name).
2. The same with `/azure-pipelines/release.yml`; rename it to **IRobot-Release**.
3. Run IRobot-Build on `main`. IRobot-Release starts by itself afterwards. The first time it waits: press **Permit**
   for the `irobot-prod` environment and the IRobot-Build pipeline.

### 5. Robot updates in the app

IRobot-Build builds the firmware for the M5Stack, but only with the update password that the M5Stack already knows.

1. Open `Firmware/ota_password.txt` on the computer that installed the current firmware, and copy the text.
2. In **IRobot-Project**: Pipelines → IRobot-Build → **Edit** → **Variables** → **New variable**. Name `otaPassword`,
   paste the text as value, tick **Keep this value secret** → OK → **Save**.
3. Run IRobot-Build on `main`.

Without the variable everything else still works, but the app offers no updates. With a wrong password the M5Stack refuses
the update and keeps its version.

The pipeline artifact `release` and the image on the NAS contain the password. Keep both private.

### 6. Check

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

Put `sudo` in front of every `docker` command if your account may not use Docker.

| Task | Command (on the NAS) |
|---|---|
| Status | `docker ps --filter name=irobot` |
| API logs | `docker logs -f irobot-api` |
| Tailscale logs | `docker logs -f irobot-tailscale` |
| Restart the app | `docker restart irobot-api` |
| Agent status | `sudo systemctl status 'vsts.agent.*irobot*'` |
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
- SqlPackage stops when a schema change could lose data. Reshape the data by hand first, or add a script that runs
  before the publish step in `deploy-database.sh`.
- The seed (sample robot, map and work area) runs only while the database has no robot.
- Changing `MSSQL_SA_PASSWORD` in `sql.env` later does not change the password inside an existing database volume.
