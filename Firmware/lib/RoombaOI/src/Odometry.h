#pragma once
// Dead reckoning from the wheel encoders (packets 43/44).
// Roomba: 508.8 counts per wheel revolution, wheel diameter 72 mm, wheelbase 235 mm.
// Error grows with distance and turning, so every run starts from the dock.

#include <cstdint>

#include "Geometry.h"

struct Pose {
    double x = 0, y = 0;  // mm
    double theta = 0;     // rad, CCW positive
};

struct OdometryParams {
    double mmPerCount = kPi * 72.0 / 508.8;  // ~0.4446 mm
    double wheelbase = 235.0;                // mm
};

class Odometry {
public:
    explicit Odometry(OdometryParams p = {}) : p_(p) {}

    // Sets the pose; the next encoder sample becomes the reference.
    void reset(Pose pose = {}) {
        pose_ = pose;
        haveRef_ = false;
        valid_ = true;
    }

    // Feed every encoder sample. Handles the 16-bit wrap-around.
    void update(uint16_t left, uint16_t right) {
        if (!haveRef_) {
            lastL_ = left;
            lastR_ = right;
            haveRef_ = true;
            return;
        }
        const int dLc = static_cast<int16_t>(static_cast<uint16_t>(left - lastL_));
        const int dRc = static_cast<int16_t>(static_cast<uint16_t>(right - lastR_));
        lastL_ = left;
        lastR_ = right;
        const double dl = dLc * p_.mmPerCount;
        const double dr = dRc * p_.mmPerCount;
        const double dc = (dl + dr) / 2;
        const double dth = (dr - dl) / p_.wheelbase;
        const double mid = pose_.theta + dth / 2;
        pose_.x += dc * std::cos(mid);
        pose_.y += dc * std::sin(mid);
        pose_.theta = normalizeAngle(pose_.theta + dth);
        travelled_ += std::fabs(dc);
    }

    // Fuses encoder distance with an external gyro heading increment (radians, CCW positive).
    void updateWithGyro(uint16_t left, uint16_t right, double gyroDeltaRad, double gyroWeight = 0.85) {
        if (!haveRef_) {
            lastL_ = left;
            lastR_ = right;
            haveRef_ = true;
            return;
        }
        const int dLc = static_cast<int16_t>(static_cast<uint16_t>(left - lastL_));
        const int dRc = static_cast<int16_t>(static_cast<uint16_t>(right - lastR_));
        lastL_ = left;
        lastR_ = right;
        const double dl = dLc * p_.mmPerCount;
        const double dr = dRc * p_.mmPerCount;
        const double dc = (dl + dr) / 2;
        const double encDth = (dr - dl) / p_.wheelbase;
        const double w = gyroWeight < 0 ? 0 : (gyroWeight > 1 ? 1 : gyroWeight);
        const double dth = w * gyroDeltaRad + (1.0 - w) * encDth;
        const double mid = pose_.theta + dth / 2;
        pose_.x += dc * std::cos(mid);
        pose_.y += dc * std::sin(mid);
        pose_.theta = normalizeAngle(pose_.theta + dth);
        travelled_ += std::fabs(dc);
    }

    const Pose& pose() const { return pose_; }
    bool valid() const { return valid_; }  // false until the first reset()
    double travelled() const { return travelled_; }

private:
    OdometryParams p_;
    Pose pose_;
    uint16_t lastL_ = 0, lastR_ = 0;
    bool haveRef_ = false;
    bool valid_ = false;
    double travelled_ = 0;
};
