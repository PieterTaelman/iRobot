#!/usr/bin/env bash
set -euo pipefail

# Creates the private IRobot Home CA used to sign the M5Stack Core2 HTTPS/wss certificate.
# Run once on the Beelink (root key stays on the server with chmod 600).

CERT_DIR="${1:-$(dirname "$0")/out}"
mkdir -p "$CERT_DIR"
chmod 700 "$CERT_DIR"

CA_KEY="$CERT_DIR/irobot-ca.key"
CA_CERT="$CERT_DIR/irobot-ca.crt"

if [[ -f "$CA_KEY" || -f "$CA_CERT" ]]; then
  echo "CA already exists in $CERT_DIR. Remove existing files first if you intentionally want to rotate it." >&2
  exit 1
fi

openssl genrsa -out "$CA_KEY" 4096
chmod 600 "$CA_KEY"

openssl req -x509 -new -nodes -key "$CA_KEY" -sha256 -days 3650 \
  -subj "/CN=IRobot Home CA/O=IRobot" \
  -out "$CA_CERT"

echo "Created CA:"
echo "  Root key (keep secret!): $CA_KEY"
echo "  Root cert (install on phone): $CA_CERT"
