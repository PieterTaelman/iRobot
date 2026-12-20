#pragma once

#include <cstdint>
#include <string>

#include "Odometry.h"
#include "Sensors.h"

namespace irb {

enum class SpikeAction : uint8_t {
    None = 0,
    BeepTest,
    DriveOneMeter,
    ToggleWifiProbe,
    SendReset,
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
    std::string modeLabel;
    std::string lastStatus;
};

/// M5StickC Plus 135x240 display, buttons (A = emergency stop, B = screens / spike test) and buzzer.
class StickUi {
public:
    void begin();
    void pollButtons(bool& emergencyStopRequested, SpikeAction& actionRequested);
    void render(const UiSnapshot& snap);
    void beepOk();
    void beepError();

private:
    uint8_t screen_ = 0;
    uint8_t selectedTest_ = 0;
    uint32_t lastDrawMs_ = 0;
    bool btnBHoldHandled_ = false;
};

}  // namespace irb
