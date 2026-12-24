#!/usr/bin/env bash
# Builds the firmware that the server offers in the app, as firmware.bin + version.txt + ota_password.txt.
# Used by azure-pipelines/build.yml. The output holds the update password: never publish it.
# Usage: OTA_PASSWORD=... bash Firmware/tools/package.sh <output folder>
set -euo pipefail

OUT="$(realpath "${1:?Pass the output folder}")"
cd "$(dirname "$0")/.."

# Azure DevOps passes the text "$(otaPassword)" when the variable does not exist.
if [[ -z "${OTA_PASSWORD:-}" || "$OTA_PASSWORD" == '$('* ]]; then
    echo "##vso[task.logissue type=warning]The secret variable otaPassword is not set, so the app will not offer robot updates."
    exit 0
fi

version="$(sed -nE 's/.*kFirmwareVersion = "([0-9.]+)".*/\1/p' src/main.cpp)"
[[ -n "$version" ]] || { echo "No kFirmwareVersion in src/main.cpp."; exit 1; }

# ota_password.py puts this password in the firmware. A wrong one stops the build there.
printf '%s' "$OTA_PASSWORD" > ota_password.txt
pio run -e core2

cp .pio/build/core2/firmware.bin ota_password.txt "$OUT/"
echo "$version" > "$OUT/version.txt"
echo "Packaged firmware $version."
