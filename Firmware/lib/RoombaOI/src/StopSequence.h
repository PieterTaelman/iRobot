#pragma once
// Keeps sending the stop until the robot really stands still. Pure logic, no I/O, so it is tested natively.
//
// One stop message is not enough. It can get lost on the USB link, and while the robot drives by itself (Seek Dock or
// the CLEAN button) it ignores wheel commands until it has switched to Safe mode.

#include <cstdint>

class StopSequence {
public:
    enum class Step : uint8_t {
        None,
        Send,    // send Safe mode, wheels 0 and motors off, then report the result with sent()
        Finish,  // the robot stands still: go back to Passive mode
        Warn,    // the robot still moves after kWarnMs; sending goes on
    };

    static constexpr uint32_t kEveryMs = 50;
    static constexpr uint32_t kStillMs = 500;
    static constexpr uint8_t kMinRounds = 5;
    /// Without sensor data nobody knows if the robot stands still, so send this many rounds (about 2 seconds).
    static constexpr uint8_t kBlindRounds = 40;
    static constexpr uint32_t kWarnMs = 3000;

    struct Input {
        bool connected = false;    // the USB serial port of the robot works
        bool freshSensors = false;
        uint32_t stillMs = 0;      // how long the wheels have been standing still
    };

    void begin(uint32_t nowMs) {
        active_ = true;
        warned_ = false;
        rounds_ = 0;
        startMs_ = nowMs;
        lastTryMs_ = nowMs - kEveryMs;  // the first round goes out at once
    }

    /// Someone gave the robot a new command to move.
    void cancel() { active_ = false; }

    bool active() const { return active_; }

    /// Only messages that really went out count. Without a connection the stop waits for the robot to come back.
    void sent(bool ok) {
        if (ok && rounds_ < kBlindRounds) ++rounds_;
    }

    /// Call every loop. The caller carries out the step.
    Step update(uint32_t nowMs, const Input& in) {
        if (!active_ || !in.connected) return Step::None;

        const bool still = in.freshSensors && in.stillMs >= kStillMs;
        if (in.freshSensors ? (still && rounds_ >= kMinRounds) : rounds_ >= kBlindRounds) {
            active_ = false;
            return Step::Finish;
        }
        if (!warned_ && in.freshSensors && !still && nowMs - startMs_ >= kWarnMs) {
            warned_ = true;
            return Step::Warn;
        }
        if (nowMs - lastTryMs_ < kEveryMs) return Step::None;
        lastTryMs_ = nowMs;
        return Step::Send;
    }

private:
    bool active_ = false;
    bool warned_ = false;
    uint8_t rounds_ = 0;
    uint32_t startMs_ = 0;
    uint32_t lastTryMs_ = 0;
};
