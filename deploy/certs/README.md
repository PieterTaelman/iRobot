# Direct HTTPS / wss:// Certificates (Own Home CA)

The M5Stack Core2 serves `wss://irobot.local/ws` directly to the phone on the home Wi-Fi.

## 1. Create the CA (once, on the Beelink)

```bash
./make-ca.sh
```

`out/irobot-ca.key` stays on the server (`chmod 600`). Never commit `out/`.

## 2. Install `irobot-ca.crt` on your phone

- **Android**: Settings → Security → Encryption & credentials → Install a certificate → CA certificate.
- **iOS**: Install the profile → Settings → General → About → Certificate Trust Settings → enable full trust.

## 3. Issue the Core2 certificate (valid 2 years)

Reserve a fixed DHCP IP for the Core2 in your router, then run:

```bash
./issue-robot-cert.sh 192.168.1.50 irobot.local
```

Load `robot.crt` and `robot.key` into the Core2's NVS (`MapStore::saveTlsCert`).
