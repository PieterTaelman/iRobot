#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

#include "Odometry.h"
#include "Sensors.h"

namespace irb {

enum class SpikeAction : uint8_t {
    None = 0,
    BeepTest,
    DriveOneMeter,
    SendReset,
    ReleaseEStop,
};

struct UiSnapshot {
    bool usbReady = false;
    bool usbAttached = false;
    bool cdcMounted = false;
    uint16_t vid = 0;
    uint16_t pid = 0;
    bool haveSensors = false;
    SensorData sensors{};
    Pose pose{};
    double travelledMm = 0.0;
    uint32_t frames = 0;
    uint32_t checksumErrors = 0;
    float fps = 0.0f;
    uint32_t freeHeapBytes = 0;
    uint32_t minFreeHeapBytes = 0;
    bool wifiProbeOn = false;
    bool driveTestActive = false;
    bool estopEngaged = false;
    std::string modeLabel;
    std::string lastStatus;
};

/// M5Stack Core2 320x240 touch display and speaker.
///
/// Emergency stop: touch the screen anywhere, touch circle A, or click the side power button.
/// The Core2 has no mechanical A/B/C buttons, so the whole screen is the stop target.
/// Hold circle C for one second to release the stop. Circle B switches screens.
class Core2Ui {
public:
    void begin();
    void pollButtons(bool& emergencyStopRequested, SpikeAction& actionRequested);
    void render(const UiSnapshot& snap);
    void beepOk();
    void beepError();

private:
    static constexpr size_t kLineCount = 10;

    struct Line {
        std::string text;
        uint32_t color = 0;
    };

    /// Draws one text row, but only when it changed (the display shares its SPI bus with the USB module).
    void drawLine(size_t row, uint32_t color, const char* format, ...) __attribute__((format(printf, 4, 5)));

    std::array<Line, kLineCount> lines_{};
    uint8_t drawnScreen_ = 0xFF;
    uint8_t screen_ = 0;
    uint8_t selectedTest_ = 0;
    uint32_t lastDrawMs_ = 0;
    bool btnBHoldHandled_ = false;
    bool btnCHoldHandled_ = false;
};

}  // namespace irb
