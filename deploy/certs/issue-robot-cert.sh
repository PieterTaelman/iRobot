#!/usr/bin/env bash
set -euo pipefail

# Issues a 2-year leaf certificate for the M5Stack Core2 signed by IRobot Home CA.
# Usage: ./issue-robot-cert.sh <robot-fixed-ip> [hostname] [cert-dir]

ROBOT_IP="${1:?Usage: $0 <robot-fixed-ip> [hostname] [cert-dir]}"
ROBOT_HOST="${2:-irobot.local}"
CERT_DIR="${3:-$(dirname "$0")/out}"

CA_KEY="$CERT_DIR/irobot-ca.key"
CA_CERT="$CERT_DIR/irobot-ca.crt"
OUT_KEY="$CERT_DIR/robot.key"
OUT_CSR="$CERT_DIR/robot.csr"
OUT_CERT="$CERT_DIR/robot.crt"
EXT_FILE="$CERT_DIR/robot.ext"

if [[ ! -f "$CA_KEY" || ! -f "$CA_CERT" ]]; then
  echo "Missing CA in $CERT_DIR. Run ./make-ca.sh first." >&2
  exit 1
fi

cat > "$EXT_FILE" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:${ROBOT_HOST},IP:${ROBOT_IP}
EOF

openssl genrsa -out "$OUT_KEY" 2048
chmod 600 "$OUT_KEY"
openssl req -new -key "$OUT_KEY" -subj "/CN=${ROBOT_HOST}" -out "$OUT_CSR"
openssl x509 -req -in "$OUT_CSR" -CA "$CA_CERT" -CAkey "$CA_KEY" -CAcreateserial \
  -out "$OUT_CERT" -days 730 -sha256 -extfile "$EXT_FILE"
rm -f "$OUT_CSR" "$EXT_FILE"

echo "Issued M5Stack Core2 TLS certificate:"
echo "  Cert: $OUT_CERT"
echo "  Key:  $OUT_KEY"
