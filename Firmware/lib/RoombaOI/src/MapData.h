#pragma once
// The learned map: room outline (the path driven along the edges) plus zones.
// Stored as JSON:
//   {"version":1,
//    "outline":[[x,y],...],
//    "zones":[{"id":1,"name":"Kitchen","type":"clean","poly":[[x,y],...]}, ...]}
// Coordinates in mm, dock = (0,0).

#include <string>
#include <vector>

#include "Geometry.h"

enum class ZoneType { Clean, NoGo };

struct Zone {
    int id = 0;
    std::string name;
    ZoneType type = ZoneType::Clean;
    Poly poly;
};

struct MapData {
    Poly outline;
    std::vector<Zone> zones;

    int nextZoneId() const;
    const Zone* find(int id) const;

    std::string toJson() const;
    // Replaces the content; returns false (and leaves *this unchanged) on bad JSON.
    bool fromJson(const std::string& json, std::string& error);
};

std::string pointsToJson(const std::vector<Point>& pts);
