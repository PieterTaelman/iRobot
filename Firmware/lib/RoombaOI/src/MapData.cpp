#include "MapData.h"

#include <ArduinoJson.h>

#include <cstdio>

#include "Json.h"

namespace {

std::string num(double v) {
    char b[32];
    std::snprintf(b, sizeof b, "%.0f", v);
    return b;
}

bool readPoints(JsonVariantConst arr, std::vector<Point>& out) {
    if (!arr.is<JsonArrayConst>()) return false;
    out.clear();
    for (JsonVariantConst p : arr.as<JsonArrayConst>()) {
        if (!p.is<JsonArrayConst>() || p.size() < 2) return false;
        if (!p[0].is<double>() || !p[1].is<double>()) return false;
        out.push_back({p[0].as<double>(), p[1].as<double>()});
    }
    return true;
}

}  // namespace

std::string pointsToJson(const std::vector<Point>& pts) {
    std::string j = "[";
    for (size_t i = 0; i < pts.size(); ++i) {
        if (i) j += ',';
        j += '[' + num(pts[i].x) + ',' + num(pts[i].y) + ']';
    }
    return j + ']';
}

int MapData::nextZoneId() const {
    int id = 1;
    for (const auto& z : zones)
        if (z.id >= id) id = z.id + 1;
    return id;
}

const Zone* MapData::find(int id) const {
    for (const auto& z : zones)
        if (z.id == id) return &z;
    return nullptr;
}

std::string MapData::toJson() const {
    std::string j = "{\"version\":1,\"outline\":" + pointsToJson(outline) + ",\"zones\":[";
    for (size_t i = 0; i < zones.size(); ++i) {
        const Zone& z = zones[i];
        if (i) j += ',';
        j += "{\"id\":" + std::to_string(z.id) + ",\"name\":" + jsonEscape(z.name) + ",\"type\":" +
             (z.type == ZoneType::NoGo ? "\"nogo\"" : "\"clean\"") + ",\"poly\":" + pointsToJson(z.poly) + "}";
    }
    return j + "]}";
}

bool MapData::fromJson(const std::string& json, std::string& error) {
    JsonDocument doc;
    DeserializationError e = deserializeJson(doc, json);
    if (e) {
        error = std::string("bad JSON: ") + e.c_str();
        return false;
    }
    MapData m;
    if (!doc["outline"].isNull() && !readPoints(doc["outline"], m.outline)) {
        error = "outline must be [[x,y],...]";
        return false;
    }
    if (!doc["zones"].isNull()) {
        if (!doc["zones"].is<JsonArrayConst>()) {
            error = "zones must be an array";
            return false;
        }
        for (JsonVariantConst zj : doc["zones"].as<JsonArrayConst>()) {
            Zone z;
            z.id = zj["id"] | 0;
            z.name = zj["name"] | "";
            std::string type = zj["type"] | "clean";
            if (type != "clean" && type != "nogo") {
                error = "zone type must be clean or nogo";
                return false;
            }
            z.type = type == "nogo" ? ZoneType::NoGo : ZoneType::Clean;
            if (!readPoints(zj["poly"], z.poly) || z.poly.size() < 3) {
                error = "zone '" + z.name + "' needs a poly with at least 3 points";
                return false;
            }
            m.zones.push_back(std::move(z));
        }
    }
    // Give zones without a (unique) id a fresh one.
    for (size_t i = 0; i < m.zones.size(); ++i) {
        bool dup = m.zones[i].id <= 0;
        for (size_t k = 0; k < i && !dup; ++k) dup = m.zones[k].id == m.zones[i].id;
        if (dup) m.zones[i].id = m.nextZoneId();
        if (m.zones[i].name.empty())
            m.zones[i].name = (m.zones[i].type == ZoneType::NoGo ? "Forbidden " : "Zone ") + std::to_string(m.zones[i].id);
    }
    *this = std::move(m);
    return true;
}
