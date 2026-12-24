#!/usr/bin/env bash
# A firmware change without a higher kFirmwareVersion would never show up as an update in the app.
# Runs on the merge commit of a pull request, so HEAD^1 is the target branch.
set -euo pipefail

if git diff --quiet HEAD^1 HEAD -- Firmware/src Firmware/lib Firmware/platformio.ini; then
    echo "The firmware did not change."
    exit 0
fi

version_at() { git show "$1:Firmware/src/main.cpp" | sed -nE 's/.*kFirmwareVersion = "([0-9.]+)".*/\1/p'; }
before="$(version_at HEAD^1)"
after="$(version_at HEAD)"
if [[ "$before" == "$after" || "$(printf '%s\n' "$before" "$after" | sort -V | tail -n 1)" != "$after" ]]; then
    echo "::error file=Firmware/src/main.cpp::The firmware changed: raise kFirmwareVersion above $before."
    exit 1
fi
echo "Firmware $before -> $after"
