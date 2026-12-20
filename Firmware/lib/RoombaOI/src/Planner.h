#pragma once
// Coverage planner: back-and-forth lanes through the chosen clean zones, with
// A* on a grid for the moves between lanes, never closer to a forbidden zone
// than robotRadius + noGoMargin.

#include <string>
#include <vector>

#include "Geometry.h"
#include "MapData.h"

struct PlanParams {
    double cell = 50;           // grid cell size, mm
    double laneSpacing = 250;   // distance between lanes, mm (main brush is ~ 280 mm wide)
    double robotRadius = 175;   // Roomba 965 is ~ 350 mm across
    double noGoMargin = 30;     // extra clearance around forbidden zones
    double minLane = 100;       // shorter lane pieces are skipped
    double startFreeRadius = 400;  // around start/home the outline is not enforced (dock sits on the edge)
};

struct Plan {
    std::vector<Point> path;   // waypoints to drive, in order (the start point not included)
    int lanes = 0;             // lanes planned
    int skipped = 0;           // lane pieces that could not be reached
    double length = 0;         // mm
    std::string error;         // non-empty if nothing could be planned
};

// start: where the robot is when the lanes begin (after undocking).
// home:  where it should end (in front of the dock).
Plan planCoverage(const MapData& map, const std::vector<int>& zoneIds, Point start, Point home,
                  const PlanParams& params = {});

// True if the robot centred at p would touch a forbidden zone (radius + margin/2).
bool touchesNoGo(const MapData& map, Point p, const PlanParams& params = {});
