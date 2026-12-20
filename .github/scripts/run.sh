#!/usr/bin/env bash
# Runs a command and, when it fails, turns its error lines into one GitHub annotation.
set -uo pipefail
log="$(mktemp)"
"$@" 2>&1 | tee "$log"
status=${PIPESTATUS[0]}
if [ "$status" -ne 0 ]; then
  summary="$(grep -E '(error|ERR!|FAIL|failed|Error:|✘|×)' "$log" | sed -E 's/^[[:space:]]+//' | awk '!seen[$0]++' | head -n 60)"
  npm_log="$(ls -t "$HOME"/.npm/_logs/*-debug-0.log 2>/dev/null | head -n 1)"
  if [ -n "$npm_log" ]; then
    summary="${summary}"$'\n'"--- npm debug log ---"$'\n'"$(grep -E 'verbose stack|error|ERESOLVE|peer' "$npm_log" | head -n 40)"
  fi
  if [ -z "$summary" ]; then summary="$(tail -n 40 "$log")"; fi
  summary="${summary//'%'/'%25'}"; summary="${summary//$'\r'/'%0D'}"; summary="${summary//$'\n'/'%0A'}"
  echo "::error title=$1 failed::${summary}"
fi
exit "$status"
