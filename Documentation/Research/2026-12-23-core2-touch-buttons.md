# 2026-12-23 — Touch buttons on the Core2 screen

Replaces the rule "any touch on the screen is an emergency stop" from
[2026-12-22 — M5Stack Core2 replaces the M5StickC Plus](2026-12-22-core2-replaces-stickc-plus.md).

## Context

Every touch was a stop, so the screen could not have buttons and the three circles below it did everything else.

## Decision

- While the robot moves, the whole screen is still the stop target.
- While it stands still, the screen has normal buttons and a STOP bar on every page.
- The stop is released with a new press of 1.5 seconds on one button.
- Tests that move or restart the robot ask for confirmation.

## Consequences

- The M5 has to know that the robot moves. It uses its own commands and the wheel encoders, so Seek Dock counts too.
- Without sensor data, movement that the M5 did not start is not seen. The STOP bar still works then.
- The emergency stop now sends Safe before Passive, because Seek Dock ignores wheel commands in Passive mode.

## Open checks

- [ ] A stop during Seek Dock on the real robot.
