#pragma once
// Decides when the robot must stay awake, when it may sleep and when to wake it. Pure logic, no I/O.
//
// In Passive mode the robot falls asleep by itself after about 5 minutes. A short change to Safe mode and back counts as
// activity, and does not move the robot. After a while without use the robot may sleep, to save its battery.

#include <algorithm>
#include <cstdint>

/// Chosen in the app and kept on the Core2.
struct SleepSettings {
    static constexpr int kMaxAwakeMinutes = 480;
    static constexpr int kLowestBatteryPercent = 10;
    static constexpr int kHighestBatteryPercent = 90;

    int awakeMinutes = 30;       // after the last use; 0 lets the robot sleep whenever it wants
    int minBatteryPercent = 25;  // below this the robot may sleep earlier

    static SleepSettings limited(int awakeMinutes, int minBatteryPercent) {
        SleepSettings s;
        s.awakeMinutes = std::max(0, std::min(awakeMinutes, +kMaxAwakeMinutes));
        s.minBatteryPercent =
            std::max(+kLowestBatteryPercent, std::min(minBatteryPercent, +kHighestBatteryPercent));
        return s;
    }
};

class SleepKeeper {
public:
    enum class Step : uint8_t { None, StayAwake, Wake };

    static constexpr uint32_t kStayAwakeEveryMs = 2UL * 60UL * 1000UL;
    static constexpr uint32_t kStandStillMs = 10UL * 1000UL;
    /// Using the robot always wakes it, also when the settings let it sleep.
    static constexpr uint32_t kWakeAfterUseMs = 2UL * 60UL * 1000UL;
    static constexpr uint32_t kWakeEveryMs = 30UL * 1000UL;
    static constexpr uint8_t kMaxWakeTries = 3;

    struct Input {
        bool connected = false;  // the USB serial port of the robot works
        bool silent = false;     // but no sensor data arrives
        bool busy = false;       // a run, manual driving, a recording, an update or a stop is active
        bool moving = false;
        bool charging = false;   // on the dock or a charger, where Safe mode is not allowed
        int batteryPercent = 0;  // last known value
    };

    void configure(const SleepSettings& settings) { settings_ = settings; }
    const SleepSettings& settings() const { return settings_; }

    /// Someone uses the robot: a touch on the screen or a command from the app.
    void used(uint32_t nowMs) {
        lastUsedMs_ = nowMs;
        wakeTries_ = 0;
    }

    /// False when the robot may fall asleep.
    bool wantsAwake(uint32_t nowMs, int batteryPercent) const {
        const uint32_t awakeMs = static_cast<uint32_t>(settings_.awakeMinutes) * 60UL * 1000UL;
        return nowMs - lastUsedMs_ < awakeMs && batteryPercent >= settings_.minBatteryPercent;
    }

    /// Call every loop. The caller carries out the step.
    Step update(uint32_t nowMs, const Input& in) {
        if (in.moving || in.busy) lastActiveMs_ = nowMs;
        if (!in.silent) wakeTries_ = 0;
        if (!in.connected || in.busy || in.moving) return Step::None;

        if (in.silent) {
            const bool justUsed = nowMs - lastUsedMs_ < kWakeAfterUseMs;
            if (!justUsed && !wantsAwake(nowMs, in.batteryPercent)) return Step::None;
            if (wakeTries_ >= kMaxWakeTries) return Step::None;
            if (wakeTries_ > 0 && nowMs - lastStepMs_ < kWakeEveryMs) return Step::None;
            ++wakeTries_;
            lastStepMs_ = nowMs;
            return Step::Wake;
        }

        if (in.charging || !wantsAwake(nowMs, in.batteryPercent)) return Step::None;
        if (nowMs - lastActiveMs_ < kStandStillMs || nowMs - lastStepMs_ < kStayAwakeEveryMs) return Step::None;
        lastStepMs_ = nowMs;
        return Step::StayAwake;
    }

private:
    SleepSettings settings_;
    uint32_t lastUsedMs_ = 0;
    uint32_t lastActiveMs_ = 0;
    uint32_t lastStepMs_ = 0;
    uint8_t wakeTries_ = 0;
};