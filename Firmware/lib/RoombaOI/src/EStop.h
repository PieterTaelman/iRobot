#pragma once
// Latched emergency stop. Pure logic, no I/O, so it is tested natively.

#include <cstdint>

#include "Drive.h"
#include "Protocol.h"

/// Once engaged, nothing may move the robot until someone releases the stop on the robot itself.
/// After the release, a joystick that was held the whole time must be let go first: otherwise the robot would
/// drive off the moment the stop is released.
class EStopLatch {
public:
    /// The app sends drive commands at 20 Hz while the joystick is held, so this gap means it was let go.
    static constexpr uint32_t kDriveGapMs = 300;

    void engage() {
        engaged_ = true;
        waitForLetGo_ = true;
    }

    void release() { engaged_ = false; }

    /// For a stop from the app: it does not latch, but a joystick that is still held must be let go first.
    void ignoreHeldDrive() { waitForLetGo_ = true; }

    bool engaged() const { return engaged_; }

    /// Call for every drive command. Returns false when the command must be ignored.
    bool allowDrive(const WheelSpeeds& request, uint32_t nowMs) {
        const bool letGo = request == WheelSpeeds{} || !haveDrive_ || nowMs - lastDriveMs_ > kDriveGapMs;
        haveDrive_ = true;
        lastDriveMs_ = nowMs;
        if (engaged_) {
            return false;
        }
        if (letGo) {
            waitForLetGo_ = false;
        }
        return !waitForLetGo_;
    }

    /// True for the other commands that make the robot move, now or as soon as recording runs.
    static bool startsMotion(proto::InboundType type) {
        switch (type) {
            case proto::InboundType::Dock:
            case proto::InboundType::MapStart:
            case proto::InboundType::RecStart:
            case proto::InboundType::RunStart:
                return true;
            default:
                return false;
        }
    }

private:
    bool engaged_ = false;
    bool waitForLetGo_ = false;
    bool haveDrive_ = false;
    uint32_t lastDriveMs_ = 0;
};
