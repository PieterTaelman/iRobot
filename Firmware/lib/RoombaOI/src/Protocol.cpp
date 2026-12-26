#include "Protocol.h"

#include <ArduinoJson.h>

#include "Json.h"

namespace proto {

bool parseInbound(const std::string& json, InboundMessage& out, std::string& error) {
    JsonDocument doc;
    DeserializationError e = deserializeJson(doc, json);
    if (e) {
        error = std::string("invalid JSON: ") + e.c_str();
        return false;
    }

    const std::string t = doc["t"] | "";
    out = InboundMessage{};

    if (t == "hello") {
        out.type = InboundType::Hello;
        out.token = doc["token"] | "";
    } else if (t == "drive") {
        out.type = InboundType::Drive;
        out.left = doc["l"] | 0;
        out.right = doc["r"] | 0;
        out.seq = doc["seq"] | 0;
    } else if (t == "stop") {
        out.type = InboundType::Stop;
    } else if (t == "dock") {
        out.type = InboundType::Dock;
    } else if (t == "mode") {
        out.type = InboundType::Mode;
        out.mode = doc["m"] | "manual";
    } else if (t == "map.start") {
        out.type = InboundType::MapStart;
    } else if (t == "rec.start") {
        out.type = InboundType::RecStart;
        out.recKind = parseRecordKind(doc["kind"] | "boundary");
    } else if (t == "rec.erase") {
        out.type = InboundType::RecErase;
        out.eraseOn = doc["on"] | false;
    } else if (t == "rec.done") {
        out.type = InboundType::RecDone;
    } else if (t == "rec.cancel") {
        out.type = InboundType::RecCancel;
    } else if (t == "map.sync") {
        out.type = InboundType::MapSync;
        if (!doc["map"].isNull()) {
            std::string mapJson;
            serializeJson(doc["map"], mapJson);
            if (!out.syncedMap.fromJson(mapJson, error)) {
                return false;
            }
            out.hasMap = true;
        }
    } else if (t == "run.start") {
        out.type = InboundType::RunStart;
        out.runId = doc["runId"] | "";
        out.cleaningMotors = doc["motors"] | true;
        if (doc["areas"].is<JsonArrayConst>()) {
            for (JsonVariantConst a : doc["areas"].as<JsonArrayConst>()) {
                if (a.is<const char*>()) out.areaIds.emplace_back(a.as<const char*>());
            }
        }
    } else if (t == "run.stop") {
        out.type = InboundType::RunStop;
        out.runId = doc["runId"] | "";
    } else if (t == "sleep.set") {
        if (!doc["min"].is<int>() || !doc["bat"].is<int>()) {
            error = "sleep.set needs min and bat";
            return false;
        }
        out.type = InboundType::SleepSet;
        out.sleep = SleepSettings::limited(doc["min"].as<int>(), doc["bat"].as<int>());
    } else if (t == "tag.scan") {
        out.type = InboundType::TagScan;
        out.tagScanOn = doc["on"] | false;
    } else {
        out.type = InboundType::Unknown;
    }

    return true;
}

std::string encodeHello(const std::string& robotId, const std::string& apiKey, const std::string& fw, int mapVersion) {
    return "{\"t\":\"hello\",\"robotId\":" + jsonEscape(robotId) +
           ",\"apiKey\":" + jsonEscape(apiKey) +
           ",\"fw\":" + jsonEscape(fw) +
           ",\"mapVersion\":" + std::to_string(mapVersion) + "}";
}

std::string encodeTelemetry(const TelemetryMessage& t) {
    char buf[192];
    std::snprintf(buf, sizeof buf,
                  "{\"t\":\"tele\",\"pose\":[%.1f,%.1f,%.3f],\"wheels\":[%d,%d],\"bat\":%d,\"oi\":",
                  t.pose.x, t.pose.y, t.pose.theta, t.leftWheel, t.rightWheel, t.batteryPercent);
    std::string out = buf;
    out += jsonEscape(t.oiMode);
    std::snprintf(buf, sizeof buf, ",\"bump\":%d,\"cliff\":%d,\"drop\":%d", t.bump, t.cliff, t.wheelDrop);
    out += buf;

    out += ",\"sleep\":{\"min\":" + std::to_string(t.sleep.awakeMinutes) +
           ",\"bat\":" + std::to_string(t.sleep.minBatteryPercent) + "}";

    if (t.runActive) {
        out += ",\"run\":{\"runId\":" + jsonEscape(t.runId) +
               ",\"state\":" + jsonEscape(t.runState) +
               ",\"index\":" + std::to_string(t.runIndex) +
               ",\"total\":" + std::to_string(t.runTotal) +
               ",\"bumps\":" + std::to_string(t.runBumps) +
               ",\"distanceMm\":" + std::to_string(static_cast<int>(t.runDistanceMm)) +
               ",\"coveragePercent\":" + std::to_string(static_cast<int>(t.runCoveragePercent)) + "}";
    }
    if (t.recKind != RecordKind::None) {
        out += ",\"rec\":{\"kind\":\"" + std::string(recordKindName(t.recKind)) +
               "\",\"n\":" + std::to_string(t.recCount) +
               ",\"closable\":" + (t.recClosable ? "true" : "false") + "}";
    }
    out += "}";
    return out;
}

std::string encodeTagScan(const TagScanMessage& t) {
    std::string out = std::string("{\"t\":\"tag\",\"running\":") + (t.running ? "true" : "false") +
                      ",\"paused\":" + (t.paused ? "true" : "false");
    if (!t.problem.empty()) out += ",\"problem\":" + jsonEscape(t.problem);
    out += ",\"devices\":[";
    for (size_t i = 0; i < t.devices.size(); ++i) {
        const TagScanMessage::Device& d = t.devices[i];
        if (i > 0) out += ",";
        out += "{\"id\":" + std::to_string(d.id) + ",\"kind\":" + jsonEscape(d.kind) +
               ",\"name\":" + jsonEscape(d.name) + ",\"rssi\":" + std::to_string(d.rssi) +
               ",\"age\":" + std::to_string(d.ageMs) + ",\"model\":" + jsonEscape(d.model) +
               ",\"mac\":" + jsonEscape(d.mac);
        if (d.battery >= 0) out += ",\"bat\":" + std::to_string(d.battery);
        out += std::string(",\"away\":") + (d.away ? "true" : "false") + "}";
    }
    return out + "]}";
}

std::string encodeRecPoints(size_t from, const std::vector<Point>& pts) {
    return "{\"t\":\"rec.pts\",\"from\":" + std::to_string(from) + ",\"pts\":" + pointsToJson(pts) + "}";
}

std::string encodeRecClosed(RecordKind kind, const std::vector<Point>& poly) {
    return "{\"t\":\"rec.closed\",\"kind\":\"" + std::string(recordKindName(kind)) +
           "\",\"poly\":" + pointsToJson(poly) + "}";
}

std::string encodeRunStatus(const std::string& runId, const std::string& state) {
    return "{\"t\":\"run.status\",\"runId\":" + jsonEscape(runId) + ",\"state\":" + jsonEscape(state) + "}";
}

std::string encodeRunFinished(const std::string& runId, bool aborted, const std::string& reason, double distanceMm,
                              int bumps, double coveragePercent, const std::vector<Point>& trail) {
    return "{\"t\":\"run.finished\",\"runId\":" + jsonEscape(runId) +
           ",\"aborted\":" + (aborted ? "true" : "false") +
           ",\"reason\":" + jsonEscape(reason) +
           ",\"distanceMm\":" + std::to_string(distanceMm) +
           ",\"bumps\":" + std::to_string(bumps) +
           ",\"coveragePercent\":" + std::to_string(coveragePercent) +
           ",\"trail\":" + pointsToJson(trail) + "}";
}

std::string encodeEvent(const std::string& level, const std::string& msg) {
    return "{\"t\":\"event\",\"level\":" + jsonEscape(level) + ",\"msg\":" + jsonEscape(msg) + "}";
}

std::string encodeBusy() { return "{\"t\":\"busy\",\"msg\":\"Another controller is connected\"}"; }

std::string encodeError(const std::string& msg) {
    return "{\"t\":\"error\",\"msg\":" + jsonEscape(msg) + "}";
}

}  // namespace proto
