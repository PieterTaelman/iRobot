# IRobot Firmware (M5Stack Core2 + M5 USB Module v1.2)

Phase 2 spike firmware and shared `RoombaOI` library.

## Structure

- `lib/RoombaOI/` — portable C++17 Open Interface library moved unchanged from `RoombaReadout` (parser, sensor decoder,
  drive safety, odometry, geometry, map JSON, lane planner, mission controller).
- `src/link/Max3421Link.*` — `OILink` adapter over the MAX3421E SPI USB host (`ACM` CDC-ACM class, 115200 8N1, DTR on).
- `src/ui/Core2Ui.*` — 320×240 M5Stack Core2 touch display, see [Screens](#screens), and buzzer alerts.
- `src/main.cpp` — Phase 2 spike: 66 Hz Safe-mode control loop, touch-screen emergency stop, packet 100 sensor readout,
  beep test, Wi-Fi heap budget check.
- `src/tag/`, `lib/TagFinder/` — finds Bluetooth tags and follows their signal, see
  [Radar](#radar).
- `test/` — native unit tests (`pio test -e native`).

## Pins (§3.1)

The module stacks on the Core2. On its DIP switches, turn on only **CH1** of `SS Select` and only **CH1** of `INT Select`
(M5Stack's [pin map](https://docs.m5stack.com/en/module/Module_USB_v1.2): CH1 is G19 and G35 on the Core2). The Core2
finds the module this way; the connection to the robot is not tested yet.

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

# Flash over Wi-Fi (after one upload with the cable)
pio run -e core2_wifi -t upload
```

## Screens

Two tabs at the top hold the pages. The arrows left and right of the title go through the pages of the open tab, and start
again after the last one. The dots below the title show which page is open.

| Tab | Pages |
|---|---|
| **Home** | **Status** (battery, robot, Wi-Fi, who controls it, last message), **Radar** (see [below](#radar)), **Sensors** (bumper, wheel drop, cliff, mode, voltage), **Position** (X, Y, distance driven, encoders) |
| **Tools** | **Actions** (beep, set home, reset the robot, Wi-Fi setup), **USB** (connection to the robot, power), **System** (version, address, memory) |

While the robot moves, the red stop screen replaces every page, see [Emergency stop](#emergency-stop).

- The tabs and pages are listed in `lib/RoombaOI/src/TouchScreen.h` (`kTabs`). `Core2Ui` draws them.
- The page is black. The other colors are the dark colors of the web app (`Client-Web/src/styles.css`). Change both together.
- The letters are Inter and Space Grotesk, like in the app. `tools/make_fonts.py` makes the files in `src/ui/fonts`. The large
  font only has the letters that the screens use; add new ones in that script.
- A page is drawn in memory (PSRAM) first. Then only the changed parts go to the display, in small strips, because the USB
  module shares its SPI bus.

## Radar

The page **Radar** shows which Bluetooth tags that work with Apple Find My are near, and how strong their signal is. It does
not decide whether the robot may drive.

**Start** turns the scan on, **Pause** turns it off. The robot is in the middle of four rings:

- A tag that told its brand, like the Fresh 'n Rebel tag, gets an orange dot and its ring lights up. The limits between
  the rings are the same as in the app (`lib/TagFinder/src/Radar.h` and `tag-zone.ts`): -60, -72 and -84 dBm. They are
  estimates.
- Every other tag gets a grey dot, for example an AirTag or a phone. After 30 seconds without a signal a dot disappears.
- Only the distance from the middle means something. Bluetooth does not know the direction, so the place on the ring is
  made up from the number of the tag.
- A tag that is locked in the app is not special here, because the phone keeps that choice.

The names and the strength in dBm are on the radar page in the app.

How it works: the tag changes its Bluetooth address regularly, so the Core2 connects once to every new Find My address
with a signal of at least -85 dBm and reads the brand. After that it only listens. It cannot tell two tags of the same
brand apart. Accessories go before AirTags, AirPods and Apple devices, which send the same kind of message; two bits in it
tell them apart. After a failed attempt the Core2 waits 30 seconds and then longer each time, but only 5 seconds when the
signal became 10 dB stronger. The brands stay known after **Pause** and **Start**, until the Core2 restarts.

Bluetooth shares the radio with Wi-Fi. It is off until **Start**, it pauses while the robot moves or works and during an
update, and it is not available during Wi-Fi setup. Check **Free memory** on **Tools** > **System** while it runs.

It starts only with at least 50 KB of free internal memory. Otherwise the page shows **Bluetooth not started** with the
reason and the free memory below it.

No signal does not mean that a tag is far away: an empty battery looks the same.

The radar page in the app (`/radar`) shows the same scan. It can start and stop it with the message `tag.scan`. The Core2
reports every second in a `tag` message whether the scan runs, and up to 10 tags: the Rebel tag first, then the strongest
others of the last 30 seconds. The strength in this list is smoothed. Per tag it sends:

- `id`: made from the Bluetooth address, so it is the same in every scan until the address changes.
- `kind`: `named` when the tag told its brand (in `name`), otherwise `unknown`.
- `model`: `accessory`, `airtag`, `airpods` or `apple`.
- `mac`: the Bluetooth address.
- `bat`: the battery as the tag reports it, 0 full, 1 medium, 2 low, 3 very low. Left out when the tag does not tell it.
- `away`: `true` when the tag is away from its owner's phone.

## Update over Wi-Fi

`core2_wifi` sends the firmware to `irobot.local`. If your network does not know that name, change it in
`upload_command` in
`platformio.ini` to the IP address from the **Home** tab.

- The first build makes a random password in `ota_password.txt` and puts it in the firmware. Git ignores the file. Only a
  computer with the same file can update the Core2. Lost it? Upload once with the cable.
- The password itself is not sent: the computer signs a one-time number and the hash of the firmware with it. But it is
  inside `firmware.bin`, which travels unencrypted over the home Wi-Fi. So keep that file private, and do not publish it.
- The robot must stand still. The Core2 refuses the update while the robot moves or cleans, or within 10 seconds after the
  last drive command, and refuses drive commands until the update is done.
- A map recording that is still open is cancelled by the update. Without an update that happens after 10 minutes without
  driving, because the app cannot always tell the robot that someone left the recording page.
- A new version must stay on the Wi-Fi for 30 seconds. If it does not within 3 minutes, or it restarts before that, the
  Core2 goes back to the previous version.
- It works over plain HTTP on port 80, so not when a TLS certificate is stored on the Core2.

### From the app

Every merge to `main` builds the firmware and delivers it with the server
([setup](../Documentation/Deployment/README.md#5-robot-updates-in-the-app)). When its `kFirmwareVersion` (`src/main.cpp`)
is higher than the version on the Core2, the app shows **Update** with an **Install** button. Then the server signs
the file and sends it. No computer is needed.

- The app only installs the latest version, which contains all earlier changes.
- Raise `kFirmwareVersion` with every firmware change, or nobody sees the update. CI checks this.
- The button is on **Home** and under **Settings** > **Robot software**, not on pages where someone may be driving or
  mapping. After **Install** the app goes to Home, which shows the progress. During a cleaning run Home hides it.
- The server first closes a map recording that was left open. When the robot is still busy it tries again for about 30
  seconds. It never stops a robot that drives: then the app asks to install when the robot stands still.
- The cross (**Later**) hides the notice until there is a newer version. **Settings** keeps the button.
- Locking the phone does not stop the update.

When the server has no firmware, the robot page asks for a file instead:

1. Build with `pio run -e core2`.
2. Open the robot page in the app and go to **Update the M5Stack**.
3. Choose `Firmware/.pio/build/core2/firmware.bin` and fill in the password from `Firmware/ota_password.txt`.
4. Tap **Install update** and wait until the app says that the new version works.

The app refuses a file that was built with another password: after such an update only the cable would still work.

## Screen in the web app

`Core2Ui` keeps a list of the shapes it draws (`lib/RoombaOI/src/ScreenMirror.h`) and sends it to the server as a
`screen` message: at most twice per second after a change, and every 5 seconds for new viewers. The robot page in the web
app draws it. It is view only.

## After remote control

Ten seconds after the last drive command the Core2 ends remote control by itself: the robot goes back to Passive mode, and
updates and tests are possible again.

## Keeping the robot awake

In Passive mode the robot falls asleep after about 5 minutes. The Core2 decides when that may happen
(`lib/RoombaOI/src/SleepKeeper.h`):

- **Stay awake:** until 30 minutes after the last touch on the screen or command from the app, the Core2 switches the robot
  to Safe mode and back every 2 minutes. The robot does not move.
- **May sleep:** after that, or when the battery is below 25%.
- **Hands off:** on the dock or charger, while the robot moves or is stopped, and during an update.
- **Waking:** using the screen or the app takes the 5 V off the USB port for 4 seconds, at most 3 times.

The time and the battery limit are on the **Settings** page of the app, under **Robot sleep**. The Core2 keeps them.

## Setting home after moving the dock

Home is the (0, 0) that every map is measured from. The Core2 does not save it: it starts at (0, 0) at the place where
the robot connects, and counts the wheels from there. After moving the dock, or when the position on the map is off:

1. Put the robot in its dock and wait until it charges.
2. On **Tools** > **Actions**, tap **Set home** and confirm. **Home** > **Position** then shows 0 mm for X and Y.

The Core2 refuses it when the robot does not charge, moves, is busy or sends no sensor data. The line below the buttons
tells which. **Reset robot** is something else: it restarts the Roomba.

Set home does not change saved maps. See [what a moved dock does to a map](../Documentation/Mapping/README.md#moving-the-dock).

## No connection to the robot

**Tools** > **USB** tells how far the USB connection gets. The line **Robot** shows:

| Text | Meaning |
|---|---|
| `Module not found` | The Core2 cannot reach the USB module: check the DIP switches and the stacking |
| `No answer: press CLEAN to wake it` (on **Status**) | The cable works, but the robot sends no sensor data: it sleeps. Press CLEAN once, or put it on the dock |
| `Nothing on the cable` | No device on the USB-A port: check the cable (it must carry data), the 5 V output on the line **Power**, and wake the robot |
| `Found, no answer yet` | A device is there, but it does not start: unplug the cable and plug it in again |
| `27A6:0002 no serial` | The device answers, but its serial port does not start |
| `27A6:0002 OK` | Connected |

## Phase 2 hardware acceptance checklist

1. Confirm Roomba 965 enumerates as CDC-ACM (`VID 0x27A6 / PID 0x0002`) in serial monitor.
2. Confirm live packet 100 frames (~66 Hz) and battery % appear on the Core2 screen.
3. Test screen, open the **Tools** tab and tap **Beep**: hear single tone in Safe mode, robot returns to Passive.
4. With Wi-Fi connected, check **Lowest** on **Tools** > **System**: confirm at least **120 KB** memory stays free.
5. Clear floor, touch the red screen to verify the emergency stop in each way the robot can move: slow driving with the app
   sticks, on its way to the dock after **Dock** in the app, and cleaning after the **CLEAN** button on the robot. Repeat the
   dock case by touching a stick in the app, and the CLEAN case by moving one.
6. Emergency stop while holding the app joystick: the robot must stay still. Hold **Hold to release** to release;
   it must only drive again after the joystick was let go.

## Wi-Fi setup

Without saved Wi-Fi, or when the saved Wi-Fi does not answer within 15 seconds after a start, the Core2 opens the network
`IRobot-setup` with the setup page on `http://192.168.4.1`. To change something later, tap **Tools** > **Wi-Fi setup**.
Tap it again to leave without saving.

The page shows the saved values, except the password, API key and pairing token: it only tells that they are saved, and
an empty field keeps them. The direct server is off during setup, because both use port 80 and the network is open.

## Emergency stop

- **Robot moving:** the whole screen turns red and a touch anywhere stops it. This also shows when the wheels turn
  without a command from the M5, for example while the robot drives to its dock.
- **Robot standing still:** there is no stop on the screen, so the pages can use all of it. The stop screen stays until the
  robot has stood still for 3 seconds. When the sensor data stops during a movement it stays for 10 seconds, because then
  nobody knows if the robot stopped.
- **No sensor data:** the Core2 cannot see that the robot starts to move by itself, for example after pressing **CLEAN** on a
  sleeping robot. The stop screen comes when the data is back, usually within 3 seconds. Until then use the side button.
- The side power button always stops, also from a normal page, but only when you let it go.

One stop message is not enough: it can get lost on the USB link, and a robot that drives by itself ignores wheel commands
until it is in Safe mode. So every stop, also from the app, is sent 20 times per second (Safe mode, wheels 0, motors off)
until the wheel encoders stand still for half a second (`lib/RoombaOI/src/StopSequence.h`). When the robot still moves after
3 seconds the screen says **Still moving! Lift it or press CLEAN**, and the sending goes on. While the emergency stop is active,
a robot that starts to move by itself is stopped again.

The stop on the screen latches. To release it, press **Hold to release** for 1.5 seconds. The touch that stopped the robot cannot release
it, and sliding off the button or adding a second finger cancels. The rules live in `lib/RoombaOI/src/TouchScreen.h` and
are tested in `test/test_touch`.

Until the stop is released on the robot, drive, dock, mapping and run commands from the app or server are refused. A
restart of the Core2 also clears the latch. A stop from the app does not latch, but a stick that is still held must be let go
before the robot drives again.
