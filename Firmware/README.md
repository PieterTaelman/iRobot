# IRobot Firmware (M5StickC Plus + M5 USB Module v1.2)

Phase 2 spike firmware and shared `RoombaOI` library.

## Structure

- `lib/RoombaOI/` — portable C++17 Open Interface library moved unchanged from `RoombaReadout` (parser, sensor decoder,
  drive safety, odometry, geometry, map JSON, lane planner, mission controller).
- `src/link/Max3421Link.*` — `OILink` adapter over the MAX3421E SPI USB host (`ACM` CDC-ACM class, 115200 8N1, DTR on).
- `src/ui/StickUi.*` — 135×240 M5StickC Plus display (USB/OI state, battery %, OI mode, frames/s, free + min heap
  watermark, emergency stop indicator) and buzzer alerts.
- `src/main.cpp` — Phase 2 spike: 66 Hz Safe-mode control loop, Button A emergency stop, Button B test cycle (beep,
  packet 100 sensor readout, 1 m drive test, Wi-Fi heap budget check).
- `test/` — native unit tests (`pio test -e native`).

## Wiring (§3.1)

| Signal | USB Module v1.2 M-Bus pin | M5StickC Plus pin |
|---|---|---|
| SCLK | 11 | G26 |
| MOSI | 7 | G32 (Grove) |
| MISO | 9 | G36 (G25 set as floating INPUT) |
| CS | 20 / 22 / 24 (DIP) | G0 (idles HIGH at boot) |
| INT | 2 / 26 (DIP) | G33 (Grove) |
| EN | 6 | 3V3 (confirm schematic first) |
| 3V3 / GND | 12 / 1, 3, 5 | 3V3 / GND |
| 5V (VBUS) | 28 | External 5.0 V buck converter (≥ 1.5 A) |

## Commands

```bash
# Run all 13 RoombaOI native unit tests
pio test -e native

# Build firmware for M5StickC Plus
pio run -e stickcplus

# Flash & open serial monitor
pio run -e stickcplus -t upload -t monitor
```

## Phase 2 hardware acceptance checklist

1. Confirm Roomba 965 enumerates as CDC-ACM (`VID 0x27A6 / PID 0x0002`) in serial monitor.
2. Confirm live packet 100 frames (~66 Hz) and battery % appear on the Stick screen.
3. Press Button B → **Beep test**: hear single tone in Safe mode, robot returns to Passive.
4. Toggle **Wi-Fi heap probe** on screen: confirm at least **120 KB free heap** with Wi-Fi STA initialized.
5. Clear floor, press Button B → **1 m drive test**: robot drives 1 m forward in Safe mode and stops cleanly; press
   Button A mid-run to verify immediate emergency stop.
