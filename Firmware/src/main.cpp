// IRobot Phase 2 firmware spike (M5StickC Plus + M5 USB Module v1.2).
//
// Proves the hardware link before building networking/mapping:
//   1. MAX3421E enumerates the Roomba 965 micro-USB port as CDC-ACM (115200 8N1, DTR on).
//   2. Streams packet 100 (~66 Hz) and decodes sensors + odometry with shared lib/RoombaOI.
//   3. Interactive tests on the Stick: beep in Safe mode, drive 1.0 m in Safe mode, Wi-Fi heap probe.
//   4. Safety invariant: Safe mode only (never Full), Button A always triggers immediate E-STOP.

#include <Arduino.h>
#include <WiFi.h>
#include <algorithm>
#include <string>

#include "Banner.h"
#include "Drive.h"
#include "OILink.h"
#include "OIStream.h"
#include "Odometry.h"
#include "Sensors.h"
#include "link/Max3421Link.h"
#include "ui/StickUi.h"

namespace {

constexpr uint32_t kStreamWatchdogMs = 3000;
constexpr uint32_t kSensorTimeoutMs = 300;
constexpr uint32_t kDriveOneMeterTimeoutMs = 10000;
constexpr int kDriveTestSpeedMmPerSec = 150;
constexpr double kDriveTestTargetMm = 1000.0;

// OI song opcodes used for the Phase 2 beep test (same bytes verified in Step 0).
constexpr uint8_t kOiSongDefine = 140;
constexpr uint8_t kOiSongPlay = 141;

irb::Max3421Link g_link;
irb::StickUi g_ui;
OIStreamParser g_parser;
BannerInfo g_banner;
Odometry g_odo;

bool g_usbReady = false;
bool g_wasCdcMounted = false;
bool g_haveSensors = false;
SensorData g_sensors{};
uint32_t g_lastFrameMs = 0;
uint32_t g_lastStreamStartMs = 0;
uint32_t g_fpsWindowStartMs = 0;
uint32_t g_fpsWindowFrames = 0;
float g_fps = 0.0f;

bool g_wifiProbeOn = false;
bool g_driveTestActive = false;
uint32_t g_driveTestStartMs = 0;
uint32_t g_lastDriveSendMs = 0;
std::string g_status = "Waiting for USB CDC-ACM";

void setStatus(const std::string& msg) {
    g_status = msg;
    Serial.printf("[app] %s\r\n", msg.c_str());
}

void sendStopPassive(const std::string& reason) {
    g_driveTestActive = false;
    if (g_link.isCdcMounted()) {
        uint8_t stopCmd[5];
        driveDirectBytes({}, stopCmd);
        g_link.write(stopCmd, sizeof(stopCmd));
        g_link.write({OI::Motors, 0});
        g_link.write({OI::Start});
    }
    setStatus(reason);
}

void startSensorStream() {
    if (!g_link.isCdcMounted()) {
        return;
    }
    g_link.write({OI::Start});
    delay(100);
    g_link.write({OI::Stream, 1, OI::PacketAll});
    g_lastStreamStartMs = millis();
    setStatus("Streaming packet 100");
}

void runBeepTest() {
    if (!g_link.isCdcMounted()) {
        setStatus("Beep failed: no USB");
        g_ui.beepError();
        return;
    }
    g_link.write({OI::Start});
    delay(50);
    g_link.write({OI::Safe});
    delay(50);
    g_link.write({kOiSongDefine, 0, 1, 72, 32});
    g_link.write({kOiSongPlay, 0});
    delay(600);
    g_link.write({OI::Start});  // Return immediately to Passive.
    g_ui.beepOk();
    setStatus("Beep test sent (Safe->Passive)");
}

void startDriveOneMeterTest() {
    if (!g_link.isCdcMounted() || !g_haveSensors) {
        setStatus("Drive failed: no sensors");
        g_ui.beepError();
        return;
    }
    g_odo.reset();
    if (!g_link.write({OI::Safe})) {
        setStatus("Drive failed: USB write");
        g_ui.beepError();
        return;
    }
    g_driveTestActive = true;
    g_driveTestStartMs = millis();
    g_lastDriveSendMs = 0;
    g_ui.beepOk();
    setStatus("Driving 1.0 m (Safe)...");
}

void toggleWifiHeapProbe() {
    g_wifiProbeOn = !g_wifiProbeOn;
    if (g_wifiProbeOn) {
        WiFi.mode(WIFI_STA);
        setStatus("Wi-Fi STA ON (heap check)");
    } else {
        WiFi.disconnect(true, false);
        WiFi.mode(WIFI_OFF);
        setStatus("Wi-Fi OFF");
    }
    g_ui.beepOk();
}

void onSensorFrame(const uint8_t* payload, size_t len) {
    // Roomba 965 quirk: packet 100 carries 94 data bytes instead of 80; the first 80 follow the OI spec.
    if (len < OI::PacketAllSize + 1 || payload[0] != OI::PacketAll) {
        return;
    }
    SensorData decoded{};
    if (!decodeSensors(payload + 1, OI::PacketAllSize, decoded)) {
        return;
    }
    g_sensors = decoded;
    g_haveSensors = true;
    g_lastFrameMs = millis();
    g_odo.update(decoded.leftEncoder, decoded.rightEncoder);
}

void stepDriveTest(uint32_t now) {
    if (!g_driveTestActive) {
        return;
    }

    if (!g_link.isCdcMounted()) {
        sendStopPassive("Drive stopped: USB lost");
        g_ui.beepError();
        return;
    }

    if (now - g_lastFrameMs > kSensorTimeoutMs) {
        sendStopPassive("Drive stopped: sensor timeout");
        g_ui.beepError();
        return;
    }

    // Give the robot 250 ms to report Safe mode after entering it.
    if (now - g_driveTestStartMs > 250 && g_sensors.oiMode != 2) {
        sendStopPassive("Drive stopped: left Safe mode");
        g_ui.beepError();
        return;
    }

    if (g_odo.travelled() >= kDriveTestTargetMm) {
        sendStopPassive("Drive 1.0 m complete");
        g_ui.beepOk();
        return;
    }

    if (now - g_driveTestStartMs >= kDriveOneMeterTimeoutMs) {
        sendStopPassive("Drive stopped: 10 s timeout");
        g_ui.beepError();
        return;
    }

    if (now - g_lastDriveSendMs >= 50) {
        std::string blockReason;
        DriveLimits limits{200};
        WheelSpeeds safe = limitDrive({kDriveTestSpeedMmPerSec, kDriveTestSpeedMmPerSec}, g_sensors, limits, blockReason);
        if (!blockReason.empty()) {
            sendStopPassive("Blocked: " + blockReason);
            g_ui.beepError();
            return;
        }
        uint8_t cmd[5];
        driveDirectBytes(safe, cmd);
        if (!g_link.write(cmd, sizeof(cmd))) {
            sendStopPassive("Drive stopped: write error");
            g_ui.beepError();
            return;
        }
        g_lastDriveSendMs = now;
    }
}

}  // namespace

void setup() {
    Serial.begin(115200);
    g_ui.begin();
    g_parser.onFrame(onSensorFrame);
    g_parser.onLine([](const std::string& line) {
        g_banner.addLine(line);
        Serial.printf("[robot] %s\r\n", line.c_str());
    });

    g_usbReady = g_link.begin();
    if (!g_usbReady) {
        setStatus("MAX3421E init failed");
        g_ui.beepError();
    }
    g_fpsWindowStartMs = millis();
}

void loop() {
    const uint32_t now = millis();

    // 1. Poll physical buttons first so Emergency Stop always wins immediately.
    bool estop = false;
    irb::SpikeAction action = irb::SpikeAction::None;
    g_ui.pollButtons(estop, action);
    if (estop) {
        sendStopPassive("E-STOP (Button A)");
        g_ui.beepError();
    } else {
        switch (action) {
            case irb::SpikeAction::BeepTest:
                runBeepTest();
                break;
            case irb::SpikeAction::DriveOneMeter:
                startDriveOneMeterTest();
                break;
            case irb::SpikeAction::ToggleWifiProbe:
                toggleWifiHeapProbe();
                break;
            case irb::SpikeAction::SendReset:
                if (g_link.isCdcMounted()) {
                    sendStopPassive("Sending OI Reset (7)...");
                    g_link.write({OI::PauseStream, 0});
                    delay(50);
                    g_link.write({OI::Reset});
                }
                break;
            case irb::SpikeAction::None:
                break;
        }
    }

    // 2. Track USB CDC attach/detach and pump incoming bytes into OIStreamParser.
    const bool cdcNow = g_link.isCdcMounted();
    if (cdcNow && !g_wasCdcMounted) {
        g_parser.reset();
        g_haveSensors = false;
        g_odo.reset();
        delay(250);
        startSensorStream();
    } else if (!cdcNow && g_wasCdcMounted) {
        sendStopPassive("USB disconnected");
        g_haveSensors = false;
    }
    g_wasCdcMounted = cdcNow;

    if (cdcNow) {
        uint8_t buf[256];
        int n = g_link.read(buf, sizeof(buf));
        if (n > 0) {
            g_parser.feed(buf, static_cast<size_t>(n));
        }

        // Watchdog: ask for packet 100 again if the Roomba went silent (e.g. woke up from sleep).
        const uint32_t lastActivity = std::max(g_lastFrameMs, g_lastStreamStartMs);
        if (now - lastActivity > kStreamWatchdogMs) {
            startSensorStream();
        }
    }

    // 3. Step active 1 m drive test (Safe mode + sensor safety).
    stepDriveTest(now);

    // 4. Update FPS every second and refresh the 135x240 display.
    if (now - g_fpsWindowStartMs >= 1000) {
        const float secs = (now - g_fpsWindowStartMs) / 1000.0f;
        g_fps = (g_parser.frames - g_fpsWindowFrames) / secs;
        g_fpsWindowFrames = g_parser.frames;
        g_fpsWindowStartMs = now;
    }

    irb::UiSnapshot snap{};
    snap.usbReady = g_usbReady;
    snap.usbAttached = g_link.isUsbAttached();
    snap.cdcMounted = cdcNow;
    snap.vid = g_link.vendorId();
    snap.pid = g_link.productId();
    snap.haveSensors = g_haveSensors;
    snap.sensors = g_sensors;
    snap.pose = g_odo.pose();
    snap.travelledMm = g_odo.travelled();
    snap.frames = g_parser.frames;
    snap.checksumErrors = g_parser.checksumErrors;
    snap.fps = g_fps;
    snap.freeHeapBytes = ESP.getFreeHeap();
    snap.minFreeHeapBytes = ESP.getMinFreeHeap();
    snap.wifiProbeOn = g_wifiProbeOn;
    snap.driveTestActive = g_driveTestActive;
    snap.modeLabel = g_driveTestActive ? "DRIVE" : (cdcNow ? "READY" : "WAIT");
    snap.lastStatus = g_status;
    g_ui.render(snap);

    delay(5);
}
