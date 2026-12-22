#include "Core2Ui.h"

#include <M5Unified.h>
#include <cstdarg>
#include <cstdio>

namespace irb {

namespace {

constexpr uint8_t kScreenCount = 3;
constexpr uint8_t kTestCount = 3;
constexpr uint32_t kMinHeapTargetBytes = 120u * 1024u;
constexpr int32_t kLineLeft = 4;
constexpr int32_t kLineTop = 6;
constexpr int32_t kLineHeight = 23;
constexpr int32_t kLineWidth = 312;

const char* testName(uint8_t index) {
    switch (index) {
        case 0: return "Beep test (Safe)";
        case 1: return "Drive 1.0 m (Safe)";
        case 2: return "OI Reset (7)";
        default: return "?";
    }
}

SpikeAction testAction(uint8_t index) {
    switch (index) {
        case 0: return SpikeAction::BeepTest;
        case 1: return SpikeAction::DriveOneMeter;
        case 2: return SpikeAction::SendReset;
        default: return SpikeAction::None;
    }
}

}  // namespace

void Core2Ui::begin() {
    auto cfg = M5.config();
    M5.begin(cfg);
    M5.Display.setRotation(1);  // 320 x 240 landscape, touch circles A/B/C at the bottom
    M5.Display.fillScreen(TFT_BLACK);
    M5.Display.setFont(&fonts::Font2);
    M5.Display.setTextSize(1);
}

void Core2Ui::pollButtons(bool& emergencyStopRequested, SpikeAction& actionRequested) {
    emergencyStopRequested = false;
    actionRequested = SpikeAction::None;

    M5.update();

    // Emergency stop (wheels + motors off, Passive): circle A, the side power button, or any touch on the screen.
    // The PMIC reports a power button click on release, so touch is the fastest way to stop.
    if (M5.BtnA.wasPressed() || M5.BtnPWR.wasClicked() || M5.BtnPWR.wasHold()) {
        emergencyStopRequested = true;
    }
    for (size_t i = 0; i < M5.Touch.getCount(); ++i) {
        const auto touch = M5.Touch.getDetail(i);
        // Rows from 240 down are the A/B/C circles below the visible screen.
        if (touch.wasPressed() && touch.y < M5.Display.height()) {
            emergencyStopRequested = true;
        }
    }

    if (M5.BtnC.pressedFor(1000)) {
        if (!btnCHoldHandled_) {
            btnCHoldHandled_ = true;
            actionRequested = SpikeAction::ReleaseEStop;
            return;
        }
    } else {
        btnCHoldHandled_ = false;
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

void Core2Ui::drawLine(size_t row, uint32_t color, const char* format, ...) {
    char text[96];
    va_list args;
    va_start(args, format);
    vsnprintf(text, sizeof(text), format, args);
    va_end(args);

    Line& line = lines_[row];
    if (line.text == text && line.color == color) {
        return;
    }
    line.text = text;
    line.color = color;

    // The padding clears what is left of a longer previous text, so no full-screen wipe is needed.
    M5.Display.setTextColor(color, static_cast<uint32_t>(TFT_BLACK));
    M5.Display.setTextPadding(kLineWidth);
    M5.Display.drawString(text, kLineLeft, kLineTop + static_cast<int32_t>(row) * kLineHeight);
}

void Core2Ui::render(const UiSnapshot& snap) {
    const uint32_t now = millis();
    if (now - lastDrawMs_ < 150) {
        return;
    }
    lastDrawMs_ = now;

    if (drawnScreen_ != screen_) {
        drawnScreen_ = screen_;
        lines_.fill({});
        M5.Display.fillScreen(TFT_BLACK);
    }

    drawLine(0, snap.driveTestActive ? TFT_YELLOW : TFT_CYAN, "IRobot [%u/%u] %s", screen_ + 1, kScreenCount,
             snap.modeLabel.c_str());

    if (screen_ == 0) {
        // Overview: USB, OI mode, Battery, FPS, Heap watermark
        const uint32_t usbColor = snap.cdcMounted ? TFT_GREEN : TFT_ORANGE;
        if (!snap.usbReady) {
            drawLine(1, usbColor, "USB: MAX3421E INIT FAILED");
        } else if (snap.cdcMounted) {
            drawLine(1, usbColor, "USB: CDC %04X:%04X OK", snap.vid, snap.pid);
        } else if (snap.usbAttached) {
            drawLine(1, usbColor, "USB: Dev %04X:%04X (no CDC)", snap.vid, snap.pid);
        } else {
            drawLine(1, usbColor, "USB: waiting for Roomba...");
        }

        if (snap.haveSensors) {
            const int pct = snap.sensors.capacity > 0
                                ? static_cast<int>((snap.sensors.charge * 100u) / snap.sensors.capacity)
                                : 0;
            drawLine(2, TFT_WHITE, "OI: %s  Bat: %d%% %.2fV", oiModeName(snap.sensors.oiMode), pct,
                     snap.sensors.voltage / 1000.0f);
            drawLine(3, TFT_WHITE, "FPS: %.1f  Err: %lu", snap.fps, static_cast<unsigned long>(snap.checksumErrors));
        } else {
            drawLine(2, TFT_WHITE, "OI: no packet 100 yet");
            drawLine(3, TFT_WHITE, " ");
        }

        const bool heapOk = snap.freeHeapBytes >= kMinHeapTargetBytes;
        drawLine(4, heapOk ? TFT_GREEN : TFT_RED, "Heap: %lu KB (min %lu KB) WiFi:%s",
                 static_cast<unsigned long>(snap.freeHeapBytes / 1024u),
                 static_cast<unsigned long>(snap.minFreeHeapBytes / 1024u), snap.wifiProbeOn ? "ON" : "OFF");
        drawLine(6, TFT_LIGHTGREY, "%s", snap.lastStatus.c_str());
    } else if (screen_ == 1) {
        // Sensors + Odometry
        const auto& s = snap.sensors;
        const bool bump = (s.bumpsWheeldrops & 0x03) != 0;
        const bool drop = (s.bumpsWheeldrops & 0x0C) != 0;
        const bool cliff = s.cliffLeft || s.cliffFrontLeft || s.cliffFrontRight || s.cliffRight;

        drawLine(1, TFT_WHITE, "Bump:%s  Drop:%s  Cliff:%s", bump ? "YES" : "no", drop ? "YES" : "no",
                 cliff ? "YES" : "no");
        drawLine(2, TFT_WHITE, "Enc L:%u  R:%u", s.leftEncoder, s.rightEncoder);
        drawLine(3, TFT_WHITE, "Pose X:%.0f Y:%.0f mm", snap.pose.x, snap.pose.y);
        drawLine(4, TFT_WHITE, "Dist: %.0f mm  Cur: %d mA", snap.travelledMm, s.current);
        drawLine(5, TFT_WHITE, "Chg: %s", chargingStateName(s.chargingState));
    } else {
        // Phase 2 Spike Tests
        for (uint8_t i = 0; i < kTestCount; ++i) {
            const bool selected = i == selectedTest_;
            drawLine(1 + i, selected ? TFT_YELLOW : TFT_LIGHTGREY, "%s %s", selected ? ">" : " ", testName(i));
        }
        drawLine(6, TFT_CYAN, "%s", snap.lastStatus.c_str());
    }

    drawLine(8, TFT_RED, snap.estopEngaged ? "STOPPED - hold C to release" : "TOUCH SCREEN = STOP");
    drawLine(9, TFT_LIGHTGREY, screen_ == 2 ? "B: next   hold B: run" : "B: next screen");
}

void Core2Ui::beepOk() {
    M5.Speaker.tone(1800, 70);
}

void Core2Ui::beepError() {
    M5.Speaker.tone(600, 180);
}

}  // namespace irb
