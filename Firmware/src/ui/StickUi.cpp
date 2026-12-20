#include "StickUi.h"

#include <M5Unified.h>
#include <cstdio>

namespace irb {

namespace {

constexpr uint8_t kScreenCount = 3;
constexpr uint8_t kTestCount = 4;
constexpr uint32_t kMinHeapTargetBytes = 120u * 1024u;

const char* testName(uint8_t index) {
    switch (index) {
        case 0: return "Beep test (Safe)";
        case 1: return "Drive 1.0 m (Safe)";
        case 2: return "Toggle Wi-Fi heap";
        case 3: return "OI Reset (7)";
        default: return "?";
    }
}

SpikeAction testAction(uint8_t index) {
    switch (index) {
        case 0: return SpikeAction::BeepTest;
        case 1: return SpikeAction::DriveOneMeter;
        case 2: return SpikeAction::ToggleWifiProbe;
        case 3: return SpikeAction::SendReset;
        default: return SpikeAction::None;
    }
}

}  // namespace

void StickUi::begin() {
    auto cfg = M5.config();
    M5.begin(cfg);
    M5.Display.setRotation(1);  // 240 x 135 landscape
    M5.Display.fillScreen(TFT_BLACK);
    M5.Display.setTextSize(1);
    M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
}

void StickUi::pollButtons(bool& emergencyStopRequested, SpikeAction& actionRequested) {
    emergencyStopRequested = false;
    actionRequested = SpikeAction::None;

    M5.update();

    // Button A is always dedicated to immediate emergency stop (wheels + motors off, Passive).
    if (M5.BtnA.wasPressed()) {
        emergencyStopRequested = true;
    }

    // Screen 2 (Spike Tests): hold B to run selected test; short click cycles test / switches screens.
    if (screen_ == 2) {
        if (M5.BtnB.pressedFor(600) && !btnBHoldHandled_) {
            btnBHoldHandled_ = true;
            actionRequested = testAction(selectedTest_);
            return;
        }
        if (M5.BtnB.wasReleased()) {
            if (!btnBHoldHandled_) {
                if (selectedTest_ + 1 < kTestCount) {
                    ++selectedTest_;
                } else {
                    selectedTest_ = 0;
                    screen_ = 0;
                }
            }
            btnBHoldHandled_ = false;
        }
    } else if (M5.BtnB.wasPressed()) {
        screen_ = static_cast<uint8_t>((screen_ + 1) % kScreenCount);
        selectedTest_ = 0;
        btnBHoldHandled_ = false;
    }
}

void StickUi::render(const UiSnapshot& snap) {
    const uint32_t now = millis();
    if (now - lastDrawMs_ < 150) {
        return;
    }
    lastDrawMs_ = now;

    M5.Display.fillScreen(TFT_BLACK);
    M5.Display.setCursor(4, 4);

    // Header bar
    M5.Display.setTextColor(snap.driveTestActive ? TFT_YELLOW : TFT_CYAN, TFT_BLACK);
    M5.Display.printf("IRobot P2 [%u/%u] %s\n", screen_ + 1, kScreenCount, snap.modeLabel.c_str());
    M5.Display.drawFastHLine(0, 16, 240, TFT_DARKGREY);
    M5.Display.setCursor(4, 22);

    if (screen_ == 0) {
        // Overview: USB, OI mode, Battery, FPS, Heap watermark
        M5.Display.setTextColor(snap.cdcMounted ? TFT_GREEN : TFT_ORANGE, TFT_BLACK);
        if (!snap.usbReady) {
            M5.Display.println("USB: MAX3421E INIT FAILED");
        } else if (snap.cdcMounted) {
            M5.Display.printf("USB: CDC %04X:%04X OK\n", snap.vid, snap.pid);
        } else if (snap.usbAttached) {
            M5.Display.printf("USB: Dev %04X:%04X (no CDC)\n", snap.vid, snap.pid);
        } else {
            M5.Display.println("USB: waiting for Roomba...");
        }

        M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
        if (snap.haveSensors) {
            int pct = snap.sensors.capacity > 0
                          ? static_cast<int>((snap.sensors.charge * 100u) / snap.sensors.capacity)
                          : 0;
            M5.Display.printf("OI: %-8s Bat: %d%% %.2fV\n",
                              oiModeName(snap.sensors.oiMode),
                              pct,
                              snap.sensors.voltage / 1000.0f);
            M5.Display.printf("FPS: %.1f  Frames: %lu  Err: %lu\n",
                              snap.fps,
                              static_cast<unsigned long>(snap.frames),
                              static_cast<unsigned long>(snap.checksumErrors));
        } else {
            M5.Display.println("OI: no packet 100 yet");
        }

        const bool heapOk = snap.freeHeapBytes >= kMinHeapTargetBytes;
        M5.Display.setTextColor(heapOk ? TFT_GREEN : TFT_RED, TFT_BLACK);
        M5.Display.printf("Heap: %lu KB (min %lu KB) WiFi:%s\n",
                          static_cast<unsigned long>(snap.freeHeapBytes / 1024u),
                          static_cast<unsigned long>(snap.minFreeHeapBytes / 1024u),
                          snap.wifiProbeOn ? "ON" : "OFF");

        M5.Display.setTextColor(TFT_LIGHTGREY, TFT_BLACK);
        M5.Display.printf("\n%s\n", snap.lastStatus.c_str());
        M5.Display.setCursor(4, 122);
        M5.Display.setTextColor(TFT_DARKGREY, TFT_BLACK);
        M5.Display.print("BtnA: E-STOP   BtnB: next");
    } else if (screen_ == 1) {
        // Sensors + Odometry
        M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
        const auto& s = snap.sensors;
        const bool bump = (s.bumpsWheeldrops & 0x03) != 0;
        const bool drop = (s.bumpsWheeldrops & 0x0C) != 0;
        const bool cliff = s.cliffLeft || s.cliffFrontLeft || s.cliffFrontRight || s.cliffRight;

        M5.Display.printf("Bump:%s Drop:%s Cliff:%s\n",
                          bump ? "YES" : "no",
                          drop ? "YES" : "no",
                          cliff ? "YES" : "no");
        M5.Display.printf("Enc L:%u  R:%u\n", s.leftEncoder, s.rightEncoder);
        M5.Display.printf("Pose X:%.0f Y:%.0f mm\n", snap.pose.x, snap.pose.y);
        M5.Display.printf("Dist: %.0f mm  Cur: %d mA\n", snap.travelledMm, s.current);
        M5.Display.printf("Chg: %s\n", chargingStateName(s.chargingState));
        M5.Display.setCursor(4, 122);
        M5.Display.setTextColor(TFT_DARKGREY, TFT_BLACK);
        M5.Display.print("BtnA: E-STOP   BtnB: tests");
    } else {
        // Phase 2 Spike Tests
        M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
        for (uint8_t i = 0; i < kTestCount; ++i) {
            M5.Display.setTextColor(i == selectedTest_ ? TFT_YELLOW : TFT_LIGHTGREY, TFT_BLACK);
            M5.Display.printf("%s %s\n", i == selectedTest_ ? ">" : " ", testName(i));
        }
        M5.Display.setTextColor(TFT_CYAN, TFT_BLACK);
        M5.Display.printf("\n%s\n", snap.lastStatus.c_str());
        M5.Display.setCursor(4, 122);
        M5.Display.setTextColor(TFT_DARKGREY, TFT_BLACK);
        M5.Display.print("BtnA:STOP  B:next  HoldB:RUN");
    }
}

void StickUi::beepOk() {
    M5.Speaker.tone(1800, 70);
}

void StickUi::beepError() {
    M5.Speaker.tone(600, 180);
}

}  // namespace irb
