#include "Drive.h"

#include <algorithm>

#include "OILink.h"

namespace {
int clampSpeed(int v, int max) { return std::max(-max, std::min(max, v)); }
}  // namespace

WheelSpeeds limitDrive(WheelSpeeds req, const SensorData& s, const DriveLimits& lim, std::string& reason) {
    reason.clear();
    const int max = std::max(0, std::min(lim.maxSpeed, 500));
    WheelSpeeds w{clampSpeed(req.left, max), clampSpeed(req.right, max)};

    const bool wheelDrop = s.bumpsWheeldrops & 0x0C;
    const bool bump = s.bumpsWheeldrops & 0x03;
    const bool cliff = s.cliffLeft || s.cliffFrontLeft || s.cliffFrontRight || s.cliffRight;

    if (wheelDrop) {
        if (w.left || w.right) reason = "wheel lifted";
        return {};
    }
    if (bump || cliff) {
        // Allow backing away (both wheels <= 0) or turning in place (opposite speeds).
        const bool backing = w.left <= 0 && w.right <= 0;
        const bool spinning = w.left == -w.right;
        if (!backing && !spinning) {
            reason = bump ? "bumper pressed: only reverse or turn" : "cliff seen: only reverse or turn";
            return {};
        }
    }
    return w;
}

void driveDirectBytes(const WheelSpeeds& w, uint8_t out[5]) {
    const uint16_t r = static_cast<uint16_t>(static_cast<int16_t>(w.right));
    const uint16_t l = static_cast<uint16_t>(static_cast<int16_t>(w.left));
    out[0] = OI::DriveDirect;
    out[1] = static_cast<uint8_t>(r >> 8);
    out[2] = static_cast<uint8_t>(r & 0xFF);
    out[3] = static_cast<uint8_t>(l >> 8);
    out[4] = static_cast<uint8_t>(l & 0xFF);
}
