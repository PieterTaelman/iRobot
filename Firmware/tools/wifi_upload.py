"""Sends firmware.bin to the Core2 over Wi-Fi. Used by: pio run -e core2_wifi -t upload"""
import hashlib
import hmac
import http.client
import json
import os
import sys
import time

FIRMWARE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def info(host):
    connection = http.client.HTTPConnection(host, 80, timeout=8)
    try:
        connection.request("GET", "/update", headers={"Connection": "close"})
        response = connection.getresponse()
        if response.status != 200:
            raise OSError(f"no update page (HTTP {response.status}). Upload once with the cable first.")
        return json.loads(response.read())
    finally:
        connection.close()


def main():
    host, image_path = sys.argv[1], sys.argv[2]
    with open(image_path, "rb") as f:
        image = f.read()
    with open(os.path.join(FIRMWARE_DIR, "ota_password.txt")) as f:
        password = f.read().strip()

    try:
        before = info(host)
    except (OSError, ValueError) as error:
        sys.exit(f"Cannot update the Core2 on {host}: {error}")

    sha256 = hashlib.sha256(image).hexdigest()
    auth = hmac.new(password.encode(), (before["nonce"] + sha256).encode(), hashlib.sha256).hexdigest()
    print(f"Sending {len(image) // 1024} KB to {host}...", flush=True)
    connection = http.client.HTTPConnection(host, 80, timeout=60)
    try:
        connection.request("POST", "/update", body=image, headers={"X-Sha256": sha256, "X-Auth": auth})
        response = connection.getresponse()
        text = response.read().decode(errors="replace")
    except OSError as error:
        sys.exit(f"The upload was refused or interrupted: {error}. Is the robot standing still?")
    finally:
        connection.close()
    print(text, flush=True)
    if response.status != 200:
        sys.exit(1)

    # The Core2 approves the new version itself after about 30 seconds on the Wi-Fi.
    print("Waiting until the new version is approved...", flush=True)
    deadline = time.time() + 120
    while time.time() < deadline:
        time.sleep(3)
        try:
            now = info(host)
        except (OSError, ValueError):
            continue
        if now["partition"] != before["partition"] and now["confirmed"]:
            print("The new version runs.")
            return
    sys.exit("The new version did not report back. Restart the Core2 to go back to the previous version.")


if __name__ == "__main__":
    main()
