# IRobot Firmware (M5Stack Core2 + M5 USB Module v1.2)

Phase 2 spike firmware and shared `RoombaOI` library.

## Structure

- `lib/RoombaOI/` — portable C++17 Open Interface library moved unchanged from `RoombaReadout` (parser, sensor decoder,
  drive safety, odometry, geometry, map JSON, lane planner, mission controller).
- `src/link/Max3421Link.*` — `OILink` adapter over the MAX3421E SPI USB host (`ACM` CDC-ACM class, 115200 8N1, DTR on).
- `src/ui/Core2Ui.*` — 320×240 M5Stack Core2 touch display (USB/OI state, battery %, OI mode, frames/s, free + min heap
  watermark, emergency stop indicator) and buzzer alerts.
- `src/main.cpp` — Phase 2 spike: 66 Hz Safe-mode control loop, touch-screen emergency stop, circle B test cycle (beep,
  packet 100 sensor readout, 1 m drive test, Wi-Fi heap budget check).
- `test/` — native unit tests (`pio test -e native`).

## Pins (§3.1)

The module stacks on the Core2. Set its DIP switches so that CS and INT match this table (not tested on hardware yet).

| Signal | M-Bus pin | Core2 pin |
|---|---|---|
| SCLK | 11 | G18 (shared with the display) |
| MOSI | 7 | G23 (shared with the display) |
| MISO | 9 | G38 (shared with the display) |
| CS | 22 (DIP) | G19 |
| INT | 2 (DIP) | G35 |
| 5V (VBUS) | 28 | 5V |

## Commands

```bash
# Run all RoombaOI native unit tests
pio test -e native

# Build firmware for M5Stack Core2
pio run -e core2

# Flash & open serial monitor
pio run -e core2 -t upload -t monitor
```

## Phase 2 hardware acceptance checklist

1. Confirm Roomba 965 enumerates as CDC-ACM (`VID 0x27A6 / PID 0x0002`) in serial monitor.
2. Confirm live packet 100 frames (~66 Hz) and battery % appear on the Core2 screen.
3. Test screen, hold circle B on **Beep test**: hear single tone in Safe mode, robot returns to Passive.
4. With Wi-Fi connected, check the heap line on the first screen: confirm at least **120 KB heap** stays free.
5. Clear floor, hold circle B on **Drive 1.0 m**: robot drives 1 m forward in Safe mode and stops cleanly; touch
   the screen mid-run to verify immediate emergency stop.
6. Emergency stop while holding the app joystick: the robot must stay still. Hold circle C for one second to release;
   it must only drive again after the joystick was let go.

## Emergency stop

A touch on the screen, circle A or the side power button stops the robot and latches. Until the stop is released on the
robot (hold circle C for one second), drive, dock, mapping and run commands from the app or server are refused. A
restart of the Core2 also clears the latch.
