#pragma once
// Decoder for OI sensor group 100: packets 7..58, 80 bytes, big-endian.
// Field comments give the OI packet id.

#include <cstddef>
#include <cstdint>
#include <string>

struct SensorData {
    uint8_t bumpsWheeldrops;     // 7   bit0 bump R, bit1 bump L, bit2 drop R, bit3 drop L
    uint8_t wall;                // 8
    uint8_t cliffLeft;           // 9
    uint8_t cliffFrontLeft;      // 10
    uint8_t cliffFrontRight;     // 11
    uint8_t cliffRight;          // 12
    uint8_t virtualWall;         // 13
    uint8_t wheelOvercurrents;   // 14  bit0 side brush, bit2 main brush, bit3 R wheel, bit4 L wheel
    uint8_t dirtDetect;          // 15
    uint8_t unused16;            // 16
    uint8_t irOmni;              // 17
    uint8_t buttons;             // 18
    int16_t distance;            // 19  mm since last frame
    int16_t angle;               // 20  degrees since last frame
    uint8_t chargingState;       // 21
    uint16_t voltage;            // 22  mV
    int16_t current;             // 23  mA (negative = discharging)
    int8_t temperature;          // 24  degC
    uint16_t charge;             // 25  mAh
    uint16_t capacity;           // 26  mAh
    uint16_t wallSignal;         // 27
    uint16_t cliffLeftSignal;    // 28
    uint16_t cliffFrontLeftSignal;   // 29
    uint16_t cliffFrontRightSignal;  // 30
    uint16_t cliffRightSignal;   // 31
    uint8_t unused32;            // 32
    uint16_t unused33;           // 33
    uint8_t chargingSources;     // 34  bit0 internal charger, bit1 home base
    uint8_t oiMode;              // 35  0 off, 1 passive, 2 safe, 3 full
    uint8_t songNumber;          // 36
    uint8_t songPlaying;         // 37
    uint8_t streamPackets;       // 38
    int16_t requestedVelocity;   // 39  mm/s
    int16_t requestedRadius;     // 40  mm
    int16_t requestedRightVelocity;  // 41
    int16_t requestedLeftVelocity;   // 42
    uint16_t leftEncoder;        // 43  counts, wraps at 65535
    uint16_t rightEncoder;       // 44
    uint8_t lightBumper;         // 45  bit0 L, bit1 FL, bit2 CL, bit3 CR, bit4 FR, bit5 R
    uint16_t lightBumpLeft;      // 46
    uint16_t lightBumpFrontLeft; // 47
    uint16_t lightBumpCenterLeft;    // 48
    uint16_t lightBumpCenterRight;   // 49
    uint16_t lightBumpFrontRight;    // 50
    uint16_t lightBumpRight;     // 51
    uint8_t irLeft;              // 52
    uint8_t irRight;             // 53
    int16_t leftMotorCurrent;    // 54  mA
    int16_t rightMotorCurrent;   // 55
    int16_t mainBrushCurrent;    // 56
    int16_t sideBrushCurrent;    // 57
    uint8_t stasis;              // 58  bit0 toggling, bit1 disabled
};

// Returns false unless len == 80.
bool decodeSensors(const uint8_t* data, size_t len, SensorData& out);

// {"groups":[{"name":"Battery","fields":[["Voltage","15.20 V"],...]},...]}
std::string sensorsToJson(const SensorData& s);

const char* oiModeName(uint8_t mode);
const char* chargingStateName(uint8_t state);
