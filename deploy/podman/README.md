# Podman Deployment (Beelink Ubuntu)

Rootless Podman Quadlet setup hosting SQL Server 2022 Express and the combined .NET 10 WebApi + Angular 22 container.

## Install

1. Copy `irobot.env.example` to `~/.config/irobot/irobot.env` (`chmod 600`) and set a strong SQL password.
2. Copy the Quadlet unit files (`irobot.network`, `irobot-sql.container`, `irobot.container`) to `~/.config/containers/systemd/`.
3. Build the image:
   ```bash
   podman build -f deploy/podman/Containerfile -t localhost/irobot:latest .
   ```
4. Reload and start:
   ```bash
   systemctl --user daemon-reload
   systemctl --user start irobot-sql.service irobot.service
   ```
5. Firewall port `5180/tcp` to your home LAN subnet only (for the M5StickC Plus `/ws/robot` link). Keep `8080` bound to `127.0.0.1` behind Tailscale Serve.
