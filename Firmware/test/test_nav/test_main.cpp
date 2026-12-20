// Navigation tests: odometry, map JSON, planner, and a simulated cleaning run.
// Run with: pio test -e native
#include <unity.h>

#include <cmath>
#include <string>

#include "MapData.h"
#include "Mission.h"
#include "Odometry.h"
#include "Planner.h"

namespace {

// Room in front of the dock (the robot reverses off the dock into -x).
MapData testMap() {
    MapData m;
    m.outline = {{0, -1000}, {0, 1000}, {-3000, 1000}, {-3000, -1000}};
    Zone clean;
    clean.id = 1;
    clean.name = "Living";
    clean.type = ZoneType::Clean;
    clean.poly = {{-500, -800}, {-500, 800}, {-2500, 800}, {-2500, -800}};
    Zone rug;
    rug.id = 2;
    rug.name = "Rug";
    rug.type = ZoneType::NoGo;
    rug.poly = {{-1300, -200}, {-1300, 200}, {-1700, 200}, {-1700, -200}};
    m.zones = {clean, rug};
    return m;
}

void integrate(Pose& p, WheelSpeeds w, double dt) {
    const double dl = w.left * dt, dr = w.right * dt;
    const double dc = (dl + dr) / 2, dth = (dr - dl) / 235.0;
    p.x += dc * std::cos(p.theta + dth / 2);
    p.y += dc * std::sin(p.theta + dth / 2);
    p.theta = normalizeAngle(p.theta + dth);
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_odometry_straight_turn_wrap() {
    Odometry o;
    o.reset();
    o.update(65500, 65500);           // reference sample
    o.update(static_cast<uint16_t>(65500 + 2249), static_cast<uint16_t>(65500 + 2249));  // wraps past 65535
    TEST_ASSERT_FLOAT_WITHIN(5, 1000, o.pose().x);
    TEST_ASSERT_FLOAT_WITHIN(1, 0, o.pose().y);

    Odometry t;
    t.reset();
    t.update(1000, 1000);
    t.update(1000 - 415, 1000 + 415);  // turn left in place by ~90 deg
    TEST_ASSERT_FLOAT_WITHIN(0.01, kPi / 2, t.pose().theta);
    TEST_ASSERT_FLOAT_WITHIN(1, 0, t.pose().x);
}

void test_map_json_roundtrip() {
    MapData m = testMap();
    MapData back;
    std::string err;
    TEST_ASSERT_TRUE_MESSAGE(back.fromJson(m.toJson(), err), err.c_str());
    TEST_ASSERT_EQUAL(4, back.outline.size());
    TEST_ASSERT_EQUAL(2, back.zones.size());
    TEST_ASSERT_EQUAL_STRING("Rug", back.zones[1].name.c_str());
    TEST_ASSERT_TRUE(back.zones[1].type == ZoneType::NoGo);
    TEST_ASSERT_FLOAT_WITHIN(0.5, -1700, back.zones[1].poly[2].x);

    TEST_ASSERT_FALSE(back.fromJson("{\"zones\":[{\"type\":\"lava\",\"poly\":[[0,0],[1,0],[0,1]]}]}", err));
    TEST_ASSERT_EQUAL(2, back.zones.size());  // unchanged after an error
}

void test_plan_avoids_nogo() {
    MapData m = testMap();
    PlanParams pp;
    Plan plan = planCoverage(m, {1}, {-350, 0}, {-400, 0}, pp);
    TEST_ASSERT_EQUAL_STRING("", plan.error.c_str());
    TEST_ASSERT_TRUE(plan.lanes >= 7);  // 1600 mm tall zone / 250 mm, some split by the rug
    // Every planned segment keeps the robot clear of the rug.
    Point prev{-350, 0};
    for (const Point& p : plan.path) {
        for (int i = 0; i <= 20; ++i) {
            Point q{prev.x + (p.x - prev.x) * i / 20.0, prev.y + (p.y - prev.y) * i / 20.0};
            TEST_ASSERT_FALSE(touchesNoGo(m, q, pp));
        }
        prev = p;
    }
    // Ends at home.
    TEST_ASSERT_FLOAT_WITHIN(1, -400, plan.path.back().x);
}

void test_plan_errors() {
    MapData m = testMap();
    TEST_ASSERT_TRUE(planCoverage(m, {}, {-350, 0}, {-400, 0}).error.size() > 0);
    TEST_ASSERT_TRUE(planCoverage(m, {2}, {-350, 0}, {-400, 0}).error.size() > 0);  // nogo is not cleanable
}

void test_simulated_run() {
    MapData m = testMap();
    PlanParams pp;
    Plan plan = planCoverage(m, {1}, {-350, 0}, {-400, 0}, pp);
    Mission mission;
    Pose pose;  // on the dock
    mission.start(plan.path, pose, true, true, [&](Point p) { return touchesNoGo(m, p, pp); });
    SensorData s{};
    const double dt = 0.015;
    bool seek = false;
    std::vector<Point> trail;
    for (int i = 0; i < 200000 && !seek; ++i) {
        MissionOutput out = mission.step(pose, s);
        seek = out.seekDock;
        integrate(pose, out.wheels, dt);
        if (i % 10 == 0) trail.push_back({pose.x, pose.y});
        TEST_ASSERT_FALSE_MESSAGE(touchesNoGo(m, {pose.x, pose.y}, pp), "robot touched the forbidden zone");
    }
    TEST_ASSERT_TRUE_MESSAGE(seek, mission.status().c_str());
    TEST_ASSERT_TRUE(mission.state() == MissionState::Done);
    TEST_ASSERT_EQUAL(0, mission.bumps());

    // Coverage: points of the clean zone that can be cleaned (not near the rug)
    // should be within ~ half a lane of the trail.
    int total = 0, covered = 0;
    for (double x = -2450; x <= -550; x += 50) {
        for (double y = -750; y <= 750; y += 50) {
            Point p{x, y};
            if (touchesNoGo(m, p, pp)) continue;
            ++total;
            for (const Point& t : trail) {
                if (dist(p, t) < 175) {
                    ++covered;
                    break;
                }
            }
        }
    }
    TEST_ASSERT_TRUE_MESSAGE(covered >= total * 0.95, ("coverage " + std::to_string(covered) + "/" + std::to_string(total)).c_str());
}

void test_bump_backs_off_and_skips() {
    Mission mission;
    Pose pose;
    mission.start({{1000, 0}, {2000, 0}}, pose, false, false, nullptr);
    SensorData s{};
    s.bumpsWheeldrops = 0x01;
    MissionOutput out = mission.step(pose, s);
    TEST_ASSERT_TRUE(out.wheels.left < 0 && out.wheels.right < 0);
    TEST_ASSERT_TRUE(mission.state() == MissionState::Backoff);
    TEST_ASSERT_EQUAL(1, mission.index());  // first waypoint skipped
    TEST_ASSERT_EQUAL(1, mission.bumps());
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_odometry_straight_turn_wrap);
    RUN_TEST(test_map_json_roundtrip);
    RUN_TEST(test_plan_avoids_nogo);
    RUN_TEST(test_plan_errors);
    RUN_TEST(test_simulated_run);
    RUN_TEST(test_bump_backs_off_and_skips);
    return UNITY_END();
}
