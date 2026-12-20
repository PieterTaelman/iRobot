#include "Sensors.h"

#include <cstdarg>
#include <cstdio>
#include <vector>

#include "Json.h"

namespace {

struct Reader {
    const uint8_t* d;
    size_t pos = 0;
    uint8_t u8() { return d[pos++]; }
    int8_t s8() { return static_cast<int8_t>(d[pos++]); }
    uint16_t u16() {
        uint16_t v = static_cast<uint16_t>((d[pos] << 8) | d[pos + 1]);
        pos += 2;
        return v;
    }
    int16_t s16() { return static_cast<int16_t>(u16()); }
};

std::string fmt(const char* f, ...) __attribute__((format(printf, 1, 2)));
std::string fmt(const char* f, ...) {
    char buf[128];
    va_list ap;
    va_start(ap, f);
    std::vsnprintf(buf, sizeof buf, f, ap);
    va_end(ap);
    return buf;
}

std::string yesNo(bool b) { return b ? "YES" : "no"; }

// Lists the names of the set bits, or "none".
std::string bits(uint8_t value, const std::vector<std::pair<uint8_t, const char*>>& names) {
    std::string out;
    for (const auto& [mask, name] : names) {
        if (value & mask) {
            if (!out.empty()) out += ", ";
            out += name;
        }
    }
    if (out.empty()) out = "none";
    return out + fmt(" (0x%02X)", value);
}

class Groups {
public:
    void group(const char* name) {
        if (!first_group_) json_ += "]},";
        first_group_ = false;
        json_ += "{\"name\":" + jsonEscape(name) + ",\"fields\":[";
        first_field_ = true;
    }
    void field(const char* name, const std::string& value) {
        if (!first_field_) json_ += ',';
        first_field_ = false;
        json_ += '[' + jsonEscape(name) + ',' + jsonEscape(value) + ']';
    }
    std::string finish() {
        if (!first_group_) json_ += "]}";
        return "{\"groups\":[" + json_ + "]}";
    }

private:
    std::string json_;
    bool first_group_ = true;
    bool first_field_ = true;
};

}  // namespace

bool decodeSensors(const uint8_t* data, size_t len, SensorData& s) {
    if (len != 80) return false;
    Reader r{data};
    s.bumpsWheeldrops = r.u8();
    s.wall = r.u8();
    s.cliffLeft = r.u8();
    s.cliffFrontLeft = r.u8();
    s.cliffFrontRight = r.u8();
    s.cliffRight = r.u8();
    s.virtualWall = r.u8();
    s.wheelOvercurrents = r.u8();
    s.dirtDetect = r.u8();
    s.unused16 = r.u8();
    s.irOmni = r.u8();
    s.buttons = r.u8();
    s.distance = r.s16();
    s.angle = r.s16();
    s.chargingState = r.u8();
    s.voltage = r.u16();
    s.current = r.s16();
    s.temperature = r.s8();
    s.charge = r.u16();
    s.capacity = r.u16();
    s.wallSignal = r.u16();
    s.cliffLeftSignal = r.u16();
    s.cliffFrontLeftSignal = r.u16();
    s.cliffFrontRightSignal = r.u16();
    s.cliffRightSignal = r.u16();
    s.unused32 = r.u8();
    s.unused33 = r.u16();
    s.chargingSources = r.u8();
    s.oiMode = r.u8();
    s.songNumber = r.u8();
    s.songPlaying = r.u8();
    s.streamPackets = r.u8();
    s.requestedVelocity = r.s16();
    s.requestedRadius = r.s16();
    s.requestedRightVelocity = r.s16();
    s.requestedLeftVelocity = r.s16();
    s.leftEncoder = r.u16();
    s.rightEncoder = r.u16();
    s.lightBumper = r.u8();
    s.lightBumpLeft = r.u16();
    s.lightBumpFrontLeft = r.u16();
    s.lightBumpCenterLeft = r.u16();
    s.lightBumpCenterRight = r.u16();
    s.lightBumpFrontRight = r.u16();
    s.lightBumpRight = r.u16();
    s.irLeft = r.u8();
    s.irRight = r.u8();
    s.leftMotorCurrent = r.s16();
    s.rightMotorCurrent = r.s16();
    s.mainBrushCurrent = r.s16();
    s.sideBrushCurrent = r.s16();
    s.stasis = r.u8();
    return r.pos == 80;
}

const char* oiModeName(uint8_t mode) {
    switch (mode) {
        case 0: return "Off";
        case 1: return "Passive";
        case 2: return "Safe";
        case 3: return "Full";
        default: return "unknown";
    }
}

const char* chargingStateName(uint8_t state) {
    switch (state) {
        case 0: return "Not charging";
        case 1: return "Reconditioning charging";
        case 2: return "Full charging";
        case 3: return "Trickle charging";
        case 4: return "Waiting";
        case 5: return "Charging fault";
        default: return "unknown";
    }
}

std::string sensorsToJson(const SensorData& s) {
    Groups g;

    g.group("Battery");
    g.field("Charging state", fmt("%s (%u)", chargingStateName(s.chargingState), s.chargingState));
    g.field("Voltage", fmt("%.2f V (%u mV)", s.voltage / 1000.0, s.voltage));
    g.field("Current", fmt("%d mA", s.current));
    g.field("Temperature", fmt("%d °C", s.temperature));
    g.field("Charge", fmt("%u mAh", s.charge));
    g.field("Capacity", fmt("%u mAh", s.capacity));
    g.field("Level", s.capacity ? fmt("%.0f %%", 100.0 * s.charge / s.capacity) : "?");
    g.field("Charging sources", bits(s.chargingSources, {{1, "internal charger"}, {2, "home base"}}));

    g.group("Open Interface");
    g.field("OI mode", fmt("%s (%u)", oiModeName(s.oiMode), s.oiMode));
    g.field("Song number", fmt("%u", s.songNumber));
    g.field("Song playing", yesNo(s.songPlaying));
    g.field("Stream packets", fmt("%u", s.streamPackets));
    g.field("Requested velocity", fmt("%d mm/s", s.requestedVelocity));
    g.field("Requested radius", fmt("%d mm", s.requestedRadius));
    g.field("Requested right velocity", fmt("%d mm/s", s.requestedRightVelocity));
    g.field("Requested left velocity", fmt("%d mm/s", s.requestedLeftVelocity));

    g.group("Buttons");
    g.field("Pressed", bits(s.buttons, {{1, "CLEAN"}, {2, "SPOT"}, {4, "DOCK/HOME"}, {8, "MINUTE"},
                                        {16, "HOUR"}, {32, "DAY"}, {64, "SCHEDULE"}, {128, "CLOCK"}}));

    g.group("Bumpers & wheel drops");
    g.field("Bump left", yesNo(s.bumpsWheeldrops & 2));
    g.field("Bump right", yesNo(s.bumpsWheeldrops & 1));
    g.field("Wheel drop left", yesNo(s.bumpsWheeldrops & 8));
    g.field("Wheel drop right", yesNo(s.bumpsWheeldrops & 4));

    g.group("Light bumper");
    g.field("Triggered", bits(s.lightBumper, {{1, "left"}, {2, "front left"}, {4, "center left"},
                                              {8, "center right"}, {16, "front right"}, {32, "right"}}));
    g.field("Left signal", fmt("%u", s.lightBumpLeft));
    g.field("Front left signal", fmt("%u", s.lightBumpFrontLeft));
    g.field("Center left signal", fmt("%u", s.lightBumpCenterLeft));
    g.field("Center right signal", fmt("%u", s.lightBumpCenterRight));
    g.field("Front right signal", fmt("%u", s.lightBumpFrontRight));
    g.field("Right signal", fmt("%u", s.lightBumpRight));

    g.group("Cliff sensors");
    g.field("Cliff left", yesNo(s.cliffLeft));
    g.field("Cliff front left", yesNo(s.cliffFrontLeft));
    g.field("Cliff front right", yesNo(s.cliffFrontRight));
    g.field("Cliff right", yesNo(s.cliffRight));
    g.field("Left signal", fmt("%u", s.cliffLeftSignal));
    g.field("Front left signal", fmt("%u", s.cliffFrontLeftSignal));
    g.field("Front right signal", fmt("%u", s.cliffFrontRightSignal));
    g.field("Right signal", fmt("%u", s.cliffRightSignal));

    g.group("Wall");
    g.field("Wall", yesNo(s.wall));
    g.field("Wall signal", fmt("%u", s.wallSignal));
    g.field("Virtual wall", yesNo(s.virtualWall));

    g.group("Motors");
    g.field("Overcurrent", bits(s.wheelOvercurrents, {{1, "side brush"}, {4, "main brush"},
                                                      {8, "right wheel"}, {16, "left wheel"}}));
    g.field("Left wheel current", fmt("%d mA", s.leftMotorCurrent));
    g.field("Right wheel current", fmt("%d mA", s.rightMotorCurrent));
    g.field("Main brush current", fmt("%d mA", s.mainBrushCurrent));
    g.field("Side brush current", fmt("%d mA", s.sideBrushCurrent));
    g.field("Stasis", bits(s.stasis, {{1, "toggling (moving)"}, {2, "disabled"}}));

    g.group("Odometry");
    g.field("Left encoder", fmt("%u", s.leftEncoder));
    g.field("Right encoder", fmt("%u", s.rightEncoder));
    g.field("Distance (since last frame)", fmt("%d mm", s.distance));
    g.field("Angle (since last frame)", fmt("%d °", s.angle));

    g.group("IR & dirt");
    g.field("IR omni", fmt("%u", s.irOmni));
    g.field("IR left", fmt("%u", s.irLeft));
    g.field("IR right", fmt("%u", s.irRight));
    g.field("Dirt detect", fmt("%u", s.dirtDetect));

    g.group("Unused bytes");
    g.field("Packet 16", fmt("%u", s.unused16));
    g.field("Packet 32", fmt("%u", s.unused32));
    g.field("Packet 33", fmt("%u", s.unused33));

    return g.finish();
}
