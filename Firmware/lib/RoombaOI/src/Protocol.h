#pragma once
// Shared JSON WebSocket message codec (direct wss:// and server /ws/robot).
// Uses ArduinoJson v7 so it runs identically on ESP32 and native host tests.

#include <cstdint>
#include <string>
#include <vector>

#include "Geometry.h"
#include "MapData.h"
#include "Odometry.h"
#include "Recorder.h"
#include "SleepKeeper.h"

namespace proto {

enum class InboundType {
    Unknown,
    Hello,
    Drive,
    Stop,
    Dock,
    Mode,
    MapStart,
    RecStart,
    RecErase,
    RecDone,
    RecCancel,
    MapSync,
    RunStart,
    RunStop,
    SleepSet,
    TagScan,
};

struct InboundMessage {
    InboundType type = InboundType::Unknown;
    std::string token;
    int left = 0;
    int right = 0;
    int seq = 0;
    std::string mode;
    RecordKind recKind = RecordKind::None;
    bool eraseOn = false;
    bool tagScanOn = false;
    std::string runId;
    std::vector<std::string> areaIds;
    bool cleaningMotors = true;
    MapData syncedMap;
    bool hasMap = false;
    SleepSettings sleep;
};

struct TelemetryMessage {
    Pose pose{};
    int leftWheel = 0;
    int rightWheel = 0;
    int batteryPercent = 0;
    std::string oiMode = "passive";
    int bump = 0;
    int cliff = 0;
    int wheelDrop = 0;
    bool runActive = false;
    std::string runId;
    std::string runState;
    size_t runIndex = 0;
    size_t runTotal = 0;
    int runBumps = 0;
    double runDistanceMm = 0;
    double runCoveragePercent = 0;
    RecordKind recKind = RecordKind::None;
    size_t recCount = 0;
    bool recClosable = false;
    SleepSettings sleep;
};

/// What the Bluetooth scan for tags hears, for the radar page in the app.
struct TagScanMessage {
    struct Device {
        uint32_t id = 0;
        std::string kind;  // "named" when the tag told its brand, else "unknown"
        std::string name;
        int rssi = 0;
        uint32_t ageMs = 0;
        std::string model;  // "accessory", "airtag", "airpods" or "apple"
        std::string mac;    // the Bluetooth address
        int battery = -1;   // 0 full, 1 medium, 2 low, 3 very low, -1 when the tag does not tell it
        bool away = false;  // away from its owner's phone
    };
    bool running = false;
    bool paused = false;
    std::string problem;
    std::vector<Device> devices;
};

bool parseInbound(const std::string& json, InboundMessage& out, std::string& error);

std::string encodeHello(const std::string& robotId, const std::string& apiKey, const std::string& fw, int mapVersion);
std::string encodeTelemetry(const TelemetryMessage& t);
std::string encodeTagScan(const TagScanMessage& t);
std::string encodeRecPoints(size_t from, const std::vector<Point>& pts);
std::string encodeRecClosed(RecordKind kind, const std::vector<Point>& poly);
std::string encodeRunStatus(const std::string& runId, const std::string& state);
std::string encodeRunFinished(const std::string& runId, bool aborted, const std::string& reason, double distanceMm,
                              int bumps, double coveragePercent, const std::vector<Point>& trail);
std::string encodeEvent(const std::string& level, const std::string& msg);
std::string encodeBusy();
std::string encodeError(const std::string& msg);

}  // namespace proto
