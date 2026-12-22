# 2026-12-22 — M5Stack Core2 replaces the M5StickC Plus

Replaces decision 1 and the hardware wiring table of
[2026-12-20 — Initial architecture and hardware decisions](2026-12-20-initial-architecture-and-hardware-decisions.md).
All other decisions stay the same.

## Context

The plan used an M5StickC Plus, wired by hand to the M5 USB Module v1.2. The ordered hardware is an M5Stack Core2 v1.3
with the same USB module. M5Stack lists the Core2 as a supported host for module v1.2.

## Decision

Use the Core2 v1.3 with the USB module stacked on its M-Bus. The PlatformIO environment `stickcplus` becomes `core2`.

| Signal | M-Bus pin | Core2 pin |
|---|---|---|
| SCLK / MOSI / MISO | 11 / 7 / 9 | G18 / G23 / G38 |
| CS | 22 (DIP) | G19 |
| INT | 2 (DIP) | G35 |

CS and INT avoid the pins of the Grove port, speaker and microphone. They come from the M5Stack pin tables and still
have to be confirmed on the hardware.

## Consequences

- No hand wiring between the M5 and the USB module.
- 8 MB PSRAM and 16 MB flash instead of no PSRAM and 4 MB flash.
- The display and the USB chip share one SPI bus, so the firmware deselects the USB chip before it releases the bus.
- The Core2 has no mechanical A/B/C buttons. Any touch on the screen is an emergency stop, and so is a click on the side
  power button.
- Stacking a module means removing the battery bottom, which also holds the IMU. Without it the gyro correction is off,
  and nothing stops the robot if the M5 loses power while driving. An M5GO Bottom2 keeps the battery and IMU.

## Open checks

- [ ] DIP switch positions for CS = M-Bus pin 22 and INT = M-Bus pin 2.
- [ ] USB-A VBUS is fed from M-Bus 5V.
- [ ] The Roomba enumerates and streams packet 100 while the display updates.
