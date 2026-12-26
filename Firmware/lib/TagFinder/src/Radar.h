#pragma once
// Where things are on the radar page. Pure logic, no drawing, so it is tested natively.

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace radar {

/// Pixels in width and height. Odd, so the robot stands exactly in the middle.
constexpr int kSize = 145;
constexpr int kMiddle = kSize / 2;
constexpr int kRings = 4;
constexpr int kRingWidth = 18;
/// The ring number of a pixel that lies outside the radar.
constexpr int kOutside = kRings;

/// The ring for a signal strength, 0 is the closest. The same limits as in the app (tag-zone.ts), which are estimates.
constexpr int ringOf(int rssi) { return rssi >= -60 ? 0 : rssi >= -72 ? 1 : rssi >= -84 ? 2 : 3; }

struct Spot {
    int x;
    int y;
};

/// Bluetooth does not tell the direction, so every tag gets a fixed one that is made from its number.
inline Spot spotOf(uint32_t id, int ring) {
    const float angle = static_cast<float>(id % 360 * 137 % 360) * 0.0174533f;
    // In the closest ring the dot would cover the robot.
    const float distance = std::max(15, ring * kRingWidth + kRingWidth / 2);
    return {kMiddle + static_cast<int>(std::lround(std::sin(angle) * distance)),
            kMiddle - static_cast<int>(std::lround(std::cos(angle) * distance))};
}

/// What one pixel needs, worked out once because angles are too slow to calculate for every frame.
struct Pixel {
    uint8_t angle;  // 0 is up, 256 is a full turn clockwise
    uint8_t ring;
    uint8_t line;  // 0 to 15: how much of the pixel is the line around its ring
};

inline Pixel pixelAt(int x, int y) {
    const float dx = static_cast<float>(x - kMiddle);
    const float dy = static_cast<float>(y - kMiddle);
    const float distance = std::sqrt(dx * dx + dy * dy);
    const int ring = std::min(kOutside, static_cast<int>(distance / kRingWidth));
    const float turn = std::atan2(dx, -dy) / 6.2831853f;
    const float toEdge = (ring + 1) * kRingWidth - distance;
    const float line = ring == kOutside ? 0.0f : std::clamp(2.0f - toEdge, 0.0f, 1.0f);
    return {static_cast<uint8_t>(static_cast<int>(std::lround(turn * 256.0f)) & 255), static_cast<uint8_t>(ring),
            static_cast<uint8_t>(std::lround(line * 15.0f))};
}

/// Brightness of the turning beam, 0 to 15. It fades out over a quarter turn behind its front edge.
constexpr int beam(uint8_t front, uint8_t angle) {
    const int behind = static_cast<uint8_t>(front - angle);
    return behind < 64 ? 15 - behind / 4 : 0;
}

}  // namespace radar
