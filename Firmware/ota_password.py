# Gives the firmware the password for updates over Wi-Fi.
# The password is made once on this computer and stays in ota_password.txt, which git ignores.
import os
import secrets

Import("env")  # noqa: F821 (provided by PlatformIO)

path = os.path.join(env.subst("$PROJECT_DIR"), "ota_password.txt")  # noqa: F821
if not os.path.exists(path):
    with open(path, "w") as f:
        f.write(secrets.token_hex(24))
with open(path) as f:
    password = f.read().strip()
if len(password) < 16 or not password.isalnum():
    raise SystemExit("ota_password.txt must hold at least 16 letters and digits")
env.Append(CPPDEFINES=[("IRB_OTA_PASSWORD", env.StringifyMacro(password))])  # noqa: F821
