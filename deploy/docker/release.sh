#!/usr/bin/env bash
# Releases IRobot on the UGREEN NAS (Docker): load the image (optional) → compose file → database (optional) →
# recreate the API → health check. Run by the Azure DevOps release pipeline on the NAS agent, or by hand over SSH.
# Usage: bash deploy/docker/release.sh [--image <irobot-image.tar.gz>] [--dacpac <Irb.Database.dacpac>]
# The stack folder holds compose.yaml and the secret files (sql.env, api.env, tailscale.env); default is the
# UGOS Docker project folder. The user running this must be allowed to use Docker (docker group).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
STACK_DIR="${IROBOT_STACK_DIR:-/volume1/docker/irobot}"
IMAGE_ARCHIVE=""
DACPAC=""
while [[ $# -gt 0 ]]; do
    case "$1" in
        --image) IMAGE_ARCHIVE="$2"; shift 2 ;;
        --dacpac) DACPAC="$2"; shift 2 ;;
        *) echo "Unknown option: $1"; exit 2 ;;
    esac
done

for f in sql.env api.env tailscale.env; do
    [[ -f "$STACK_DIR/$f" ]] || { echo "Missing $STACK_DIR/$f (see Documentation/Deployment/README.md)."; exit 1; }
done

if [[ -n "$IMAGE_ARCHIVE" ]]; then
    echo "Loading $(basename "$IMAGE_ARCHIVE")..."
    # The archive carries both the version tag and 'latest', so compose picks up the new image.
    docker load -i "$IMAGE_ARCHIVE"
fi

# The compose file and the Tailscale Serve config may have changed in this release. The secret files are never
# touched here.
cp "$HERE/compose.yaml" "$STACK_DIR/compose.yaml"
mkdir -p "$STACK_DIR/tailscale/config"
serve_changed=0
if ! cmp -s "$HERE/tailscale/config/serve.json" "$STACK_DIR/tailscale/config/serve.json"; then
    # On the very first release there is nothing to restart: the container starts with the new file.
    if [[ -f "$STACK_DIR/tailscale/config/serve.json" ]]; then serve_changed=1; fi
    cp "$HERE/tailscale/config/serve.json" "$STACK_DIR/tailscale/config/serve.json"
fi
compose() { docker compose --project-directory "$STACK_DIR" -f "$STACK_DIR/compose.yaml" "$@"; }

echo "Starting SQL Server and Tailscale..."
compose up -d sql tailscale
# The Tailscale container reads serve.json only on start.
if [[ $serve_changed -eq 1 ]]; then compose restart tailscale; fi

if [[ -n "$DACPAC" ]]; then
    IROBOT_STACK_DIR="$STACK_DIR" bash "$HERE/deploy-database.sh" "$DACPAC"
fi

echo "Recreating the API..."
compose up -d --force-recreate --no-deps api

echo "Waiting for /health/ready..."
for _ in $(seq 1 45); do
    # The API shares the Tailscale container's network, so its port is only reachable from in there.
    if docker exec irobot-tailscale wget -qO- http://127.0.0.1:8080/health/ready >/dev/null 2>&1; then
        echo "IRobot is up."
        # Keep the five newest versions for a rollback; remove older ones.
        docker images localhost/irobot --format '{{.Repository}}:{{.Tag}}' \
            | grep -v ':latest$' | sort -rV | tail -n +6 | xargs -r docker rmi >/dev/null 2>&1 || true
        exit 0
    fi
    sleep 2
done

echo "The API did not become healthy. Last log lines:"
docker logs --tail 50 irobot-api || true
exit 1
