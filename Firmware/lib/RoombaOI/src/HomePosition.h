#pragma once
// Decides whether the current position may become home, the (0, 0) that every map is measured from.
// Pure logic, no I/O, so it is tested natively.

struct HomeCheck {
    bool busy = false;         // cleaning run, recording, stop in progress or firmware update
    bool moving = false;
    bool freshSensors = false;
    bool charging = false;     // power from the dock
};

/// Returns why home cannot be set now, or nullptr when it can.
/// The robot must charge: the dock is the only place that it can find back by itself.
inline const char* homeRefusal(const HomeCheck& c) {
    if (c.busy) return "Home not set: robot is busy";
    if (c.moving) return "Home not set: robot is moving";
    if (!c.freshSensors) return "Home not set: no sensor data";
    if (!c.charging) return "Home not set: put the robot in its dock";
    return nullptr;
}
