#!/usr/bin/env bash
# Publishes the SSDT schema (dacpac) to the SQL Server container on the NAS and seeds a new database.
# SqlPackage only adds and alters what changed and stops on possible data loss; it never drops the database.
# Usage:  bash deploy/docker/deploy-database.sh path/to/Irb.Database.dacpac
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STACK_DIR="${IROBOT_STACK_DIR:-/volume1/docker/irobot}"
DACPAC="$(realpath "${1:?Pass the path to Irb.Database.dacpac}")"
DATABASE=IRobotDatabase
SEED="$REPO_ROOT/Code/Database/Irb.Database/Seed/Seed.sql"
# Compose names the default network after the project ('name: irobot' in compose.yaml).
NETWORK=irobot_default

[[ -f "$DACPAC" ]] || { echo "No dacpac at $DACPAC."; exit 1; }

# shellcheck disable=SC1091
source "$STACK_DIR/sql.env"
export SA_PASSWORD="$MSSQL_SA_PASSWORD"

sqlcmd_in_container() {
    # The password comes from the container's own environment, so it never shows on the host's command line.
    docker exec -i irobot-sql bash -c \
        '/opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -P "$MSSQL_SA_PASSWORD" '"$*"
}

echo "Waiting for SQL Server..."
for _ in $(seq 1 60); do
    if sqlcmd_in_container -Q "\"SELECT 1\"" >/dev/null 2>&1; then break; fi
    sleep 2
done
sqlcmd_in_container -Q "\"SELECT 1\"" >/dev/null

echo "Publishing $(basename "$DACPAC")..."
# SqlPackage runs in a throw-away SDK container on the stack's network; the tool is cached in a volume.
# DOTNET_ROLL_FORWARD lets the tool (built for an older .NET) run on the .NET 10 runtime of the image.
docker run --rm --network "$NETWORK" \
    -v irobot-sqlpackage:/tools \
    -v "$(dirname "$DACPAC")":/dacpac:ro \
    -e SA_PASSWORD -e DOTNET_ROLL_FORWARD=Major \
    -e DACPAC_NAME="$(basename "$DACPAC")" -e DATABASE="$DATABASE" \
    mcr.microsoft.com/dotnet/sdk:10.0 bash -c '
        set -e
        [ -x /tools/sqlpackage ] || dotnet tool install microsoft.sqlpackage --tool-path /tools
        /tools/sqlpackage /Action:Publish /SourceFile:"/dacpac/$DACPAC_NAME" \
            /TargetServerName:sql /TargetDatabaseName:"$DATABASE" \
            /TargetUser:sa /TargetPassword:"$SA_PASSWORD" /TargetTrustServerCertificate:True \
            /p:BlockOnPossibleDataLoss=True'

# Only on a new database: the seed holds a sample map and work area, and running it again would bring them back after
# you deleted them in the app.
robots="$(sqlcmd_in_container -d "$DATABASE" -h -1 -Q "\"SET NOCOUNT ON; SELECT COUNT(*) FROM dbo.Robot\"" | tr -d '[:space:]')"
if [[ "$robots" == "0" ]]; then
    echo "Running the seed script..."
    sqlcmd_in_container -d "$DATABASE" < "$SEED"
fi
echo "Database $DATABASE is up to date."
