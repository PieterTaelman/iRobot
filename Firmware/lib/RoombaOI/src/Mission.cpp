#include "Mission.h"

#include <algorithm>
#include <cmath>

const char* missionStateName(MissionState s) {
    switch (s) {
        case MissionState::Idle: return "idle";
        case MissionState::Undock: return "undocking";
        case MissionState::Follow: return "cleaning";
        case MissionState::Backoff: return "backing off";
        case MissionState::Done: return "done";
        case MissionState::Aborted: return "aborted";
    }
    return "?";
}

void Mission::start(std::vector<Point> path, const Pose& startPose, bool undock, bool motors, NoGoTest noGo,
                    MissionParams p) {
    p_ = p;
    path_ = std::move(path);
    noGo_ = std::move(noGo);
    index_ = 0;
    bumps_ = 0;
    motors_ = motors;
    seekSent_ = false;
    backoffFrom_ = {startPose.x, startPose.y};
    state_ = undock ? MissionState::Undock : MissionState::Follow;
    status_ = undock ? "reversing off the dock" : "following the path";
}

void Mission::abort(const std::string& why) {
    if (!active()) return;
    state_ = MissionState::Aborted;
    status_ = "aborted: " + why;
}

void Mission::skipAfterObstacle(const Pose& pose, const char* what) {
    ++bumps_;
    if (bumps_ > p_.maxBumps) {
        state_ = MissionState::Aborted;
        status_ = "aborted: too many obstacles (" + std::to_string(bumps_) + ")";
        return;
    }
    backoffFrom_ = {pose.x, pose.y};
    state_ = MissionState::Backoff;
    status_ = std::string(what) + ": backing off, skipping waypoint " + std::to_string(index_ + 1);
    if (index_ < path_.size()) ++index_;
}

MissionOutput Mission::step(const Pose& pose, const SensorData& s) {
    MissionOutput out;
    const Point here{pose.x, pose.y};

    switch (state_) {
        case MissionState::Idle:
        case MissionState::Aborted:
            return out;

        case MissionState::Done:
            if (!seekSent_) {
                out.seekDock = true;
                seekSent_ = true;
            }
            return out;

        case MissionState::Undock:
            if (dist(here, backoffFrom_) >= p_.undock) {
                state_ = MissionState::Follow;
                status_ = "following the path";
                break;
            }
            out.wheels = {-100, -100};
            return out;

        case MissionState::Backoff:
            out.cleaningMotors = motors_;
            if (dist(here, backoffFrom_) >= p_.backoff) {
                state_ = MissionState::Follow;
                status_ = "following the path";
                break;
            }
            out.wheels = {-100, -100};
            return out;

        case MissionState::Follow:
            break;
    }

    // ---- Follow
    out.cleaningMotors = motors_;
    if (s.bumpsWheeldrops & 0x03) {
        skipAfterObstacle(pose, "bump");
        if (state_ == MissionState::Backoff) out.wheels = {-100, -100};
        else out = {};
        return out;
    }

    while (index_ < path_.size() && dist(here, path_[index_]) < p_.reach) ++index_;
    if (index_ >= path_.size()) {
        state_ = MissionState::Done;
        status_ = "done: sending Seek Dock";
        out = {};
        out.seekDock = true;
        seekSent_ = true;
        return out;
    }

    const Point target = path_[index_];
    const double err = normalizeAngle(std::atan2(target.y - here.y, target.x - here.x) - pose.theta);

    if (std::fabs(err) > p_.turnInPlace) {
        // Turning in place does not move the centre, so it is always allowed.
        const int t = p_.turnSpeed;
        out.wheels = err > 0 ? WheelSpeeds{-t, t} : WheelSpeeds{t, -t};
        return out;
    }

    const Point ahead{here.x + p_.lookAhead * std::cos(pose.theta), here.y + p_.lookAhead * std::sin(pose.theta)};
    if (noGo_ && noGo_(ahead)) {
        skipAfterObstacle(pose, "forbidden zone ahead");
        if (state_ == MissionState::Backoff) out.wheels = {-100, -100};
        else out = {};
        return out;
    }

    const double omega = p_.steerGain * err;  // rad/s
    const double v = p_.cruise * (1.0 - 0.5 * std::fabs(err) / p_.turnInPlace);
    const double diff = omega * p_.wheelbase / 2;
    out.wheels = {static_cast<int>(std::lround(v - diff)), static_cast<int>(std::lround(v + diff))};
    return out;
}
