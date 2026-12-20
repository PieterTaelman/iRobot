#pragma once
// Manual driving (arrow keys) on top of the Open Interface, in Safe mode only.
// Pure logic, no I/O: shared by the laptop build and the later M5Stack build.

#include <cstdint>
#include <string>

#include "Sensors.h"

struct WheelSpeeds {
    int left = 0;   // mm/s, positive = forward
    int right = 0;
    bool operator==(const WheelSpeeds& o) const { return left == o.left && right == o.right; }
};

struct DriveLimits {
    int maxSpeed = 300;  // mm/s per wheel (OI allows 500; the robot is tethered by USB)
};

// Clamps the request and blocks unsafe motion based on the latest sensors:
//   - wheel lifted (wheel drop)      -> stop
//   - bumper or cliff pressed/seen   -> only backing away or turning in place
// `reason` explains a block ("" if the request went through unchanged apart from clamping).
WheelSpeeds limitDrive(WheelSpeeds request, const SensorData& s, const DriveLimits& lim, std::string& reason);

// 145 Drive Direct: right velocity first, then left, both 16-bit big-endian.
void driveDirectBytes(const WheelSpeeds& w, uint8_t out[5]);
