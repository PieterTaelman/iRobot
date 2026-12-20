#pragma once
// The learned map: room outline (legacy) or Navimow work areas + no-go zones + channels.
// Supports both legacy JSON (outline/zones) and server map.sync JSON (version/workAreas/noGoZones/channels).
// Coordinates in mm, dock = (0,0).

#include <string>
#include <vector>

#include "Geometry.h"

enum class ZoneType { Clean, NoGo };

struct Zone {
    int id = 0;
    std::string externalId;  // Server GUID when synced from map.sync
    std::string name;
    ZoneType type = ZoneType::Clean;
    bool cleanByDefault = true;
    Poly poly;
};

struct Channel {
    int id = 0;
    std::string externalId;
    std::string name;
    std::vector<Point> polyline;
    double widthMm = 400.0;
};

struct MapData {
    int version = 1;
    std::string id;
    std::string name;
    Poly outline;
    std::vector<Zone> zones;
    std::vector<Channel> channels;

    int nextZoneId() const;
    int nextChannelId() const;
    const Zone* find(int id) const;
    const Zone* findByExternalId(const std::string& extId) const;

    std::string toJson() const;
    // Replaces the content; returns false (and leaves *this unchanged) on bad JSON.
    bool fromJson(const std::string& json, std::string& error);
};

std::string pointsToJson(const std::vector<Point>& pts);
