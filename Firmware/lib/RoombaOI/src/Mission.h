#pragma once
// Runs a planned path: undock (reverse), follow the waypoints, back off and skip
// on bumps or when about to touch a forbidden zone, then ask for Seek Dock.
// Pure logic: the caller feeds pose + sensors every frame and sends the output.

#include <functional>
#include <string>
#include <vector>

#include "Drive.h"
#include "Geometry.h"
#include "Odometry.h"
#include "Sensors.h"

struct MissionParams {
    int cruise = 150;          // mm/s on lanes
    int turnSpeed = 90;        // mm/s per wheel when turning in place
    double reach = 50;         // waypoint reached within this distance, mm
    double turnInPlace = 0.6;  // rad: larger heading error -> stop and turn first
    double steerGain = 2.0;    // rad/s per rad of heading error
    double undock = 350;       // mm to reverse off the dock
    double backoff = 100;      // mm to reverse after a bump
    double lookAhead = 60;     // mm ahead checked against forbidden zones
    int maxBumps = 12;         // more bumps in one run -> abort
    double wheelbase = 235;
};

enum class MissionState { Idle, Undock, Follow, Backoff, Done, Aborted };

const char* missionStateName(MissionState s);

struct MissionOutput {
    WheelSpeeds wheels;
    bool cleaningMotors = false;  // brushes + vacuum wanted
    bool seekDock = false;        // set once when the run is finished
};

class Mission {
public:
    using NoGoTest = std::function<bool(Point)>;  // true = robot centred here touches a forbidden zone

    void start(std::vector<Point> path, const Pose& startPose, bool undock, bool motors, NoGoTest noGo,
               MissionParams p = {});
    void abort(const std::string& why);

    MissionOutput step(const Pose& pose, const SensorData& s);

    MissionState state() const { return state_; }
    bool active() const { return state_ == MissionState::Undock || state_ == MissionState::Follow ||
                                 state_ == MissionState::Backoff; }
    const std::string& status() const { return status_; }
    size_t index() const { return index_; }
    size_t size() const { return path_.size(); }
    int bumps() const { return bumps_; }
    const std::vector<Point>& path() const { return path_; }

private:
    void skipAfterObstacle(const Pose& pose, const char* what);

    MissionParams p_;
    std::vector<Point> path_;
    NoGoTest noGo_;
    MissionState state_ = MissionState::Idle;
    std::string status_ = "idle";
    size_t index_ = 0;
    int bumps_ = 0;
    bool motors_ = false;
    bool seekSent_ = false;
    Point backoffFrom_;
};
