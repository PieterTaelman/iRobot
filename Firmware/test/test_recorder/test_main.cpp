// Phase 4-6 native tests: recorder, eraser, channels, large map planner, protocol codec, gyro fusion.
// Run with: pio test -e native
#include <unity.h>

#include <cmath>
#include <cstring>
#include <string>
#include <vector>

#include "Geometry.h"
#include "MapData.h"
#include "Odometry.h"
#include "Planner.h"
#include "Protocol.h"
#include "Recorder.h"

namespace {

MapData twoRoomChannelMap() {
    MapData m;
    m.version = 3;
    Zone living;
    living.id = 1;
    living.externalId = "area-1";
    living.name = "Living";
    living.type = ZoneType::Clean;
    living.poly = {{0, 0}, {2000, 0}, {2000, 2000}, {0, 2000}};

    Zone kitchen;
    kitchen.id = 2;
    kitchen.externalId = "area-2";
    kitchen.name = "Kitchen";
    kitchen.type = ZoneType::Clean;
    kitchen.poly = {{2800, 0}, {4800, 0}, {4800, 2000}, {2800, 2000}};

    Zone nogo;
    nogo.id = 3;
    nogo.name = "Bowls";
    nogo.type = ZoneType::NoGo;
    nogo.poly = {{1600, 200}, {2000, 200}, {2000, 600}, {1600, 600}};  // sits on the edge of Living

    Channel door;
    door.id = 1;
    door.name = "Door";
    door.widthMm = 450;
    door.polyline = {{1900, 1200}, {2900, 1200}};

    m.zones = {living, kitchen, nogo};
    m.channels = {door};
    return m;
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_recorder_boundary_sample_erase_and_close() {
    MapData empty;
    MapRecorder rec;
    rec.start(RecordKind::Boundary, {0, 0});
    TEST_ASSERT_EQUAL(1, rec.count());

    // Moving less than 30 mm must not append a sample.
    TEST_ASSERT_FALSE(rec.recordSample({10, 0}));
    TEST_ASSERT_TRUE(rec.recordSample({1000, 0}));
    TEST_ASSERT_TRUE(rec.recordSample({1000, 1000}));
    TEST_ASSERT_TRUE(rec.recordSample({0, 1000}));
    TEST_ASSERT_EQUAL(4, rec.count());

    // Close enough to start (<= 300 mm).
    TEST_ASSERT_TRUE(rec.closable(empty, {100, 100}));

    // Eraser unwinds the tail and commands reverse wheel speeds.
    rec.setErasing(true);
    WheelSpeeds rev = rec.eraseStep({0, 1000});
    TEST_ASSERT_TRUE(rev.left < 0 && rev.right < 0);
    TEST_ASSERT_EQUAL(3, rec.count());
    rec.setErasing(false);

    // Re-add corner and finish.
    TEST_ASSERT_TRUE(rec.recordSample({0, 1000}));
    std::vector<Point> poly;
    std::string err;
    TEST_ASSERT_TRUE_MESSAGE(rec.finish(empty, poly, err), err.c_str());
    TEST_ASSERT_EQUAL(4, poly.size());
    TEST_ASSERT_FALSE(rec.active());
}

void test_recorder_rejects_self_crossing_and_small_area() {
    MapData empty;
    MapRecorder rec;
    std::vector<Point> out;
    std::string err;

    rec.start(RecordKind::Boundary, {0, 0});
    rec.recordSample({400, 0});
    rec.recordSample({400, 400});
    rec.recordSample({0, 400});
    TEST_ASSERT_FALSE(rec.finish(empty, out, err));

    rec.start(RecordKind::Boundary, {0, 0});
    rec.recordSample({2000, 2000});
    rec.recordSample({2000, 0});
    rec.recordSample({0, 2000});
    TEST_ASSERT_FALSE(rec.finish(empty, out, err));
}

void test_recorder_channel_validation() {
    MapData m = twoRoomChannelMap();
    MapRecorder rec;
    rec.start(RecordKind::Channel, {1900, 1200});
    rec.recordSample({2400, 1200});
    rec.recordSample({2900, 1200});
    TEST_ASSERT_TRUE(rec.closable(m, {2900, 1200}));

    std::vector<Point> line;
    std::string err;
    TEST_ASSERT_TRUE_MESSAGE(rec.finish(m, line, err), err.c_str());
    TEST_ASSERT_TRUE(line.size() >= 2);
}

void test_planner_two_rooms_via_channel_and_no_lanes_outside() {
    MapData m = twoRoomChannelMap();
    PlanParams pp;
    Plan plan = planCoverage(m, {1, 2}, {400, 400}, {400, 400}, pp);
    TEST_ASSERT_EQUAL_STRING("", plan.error.c_str());
    TEST_ASSERT_TRUE(plan.lanes >= 8);
    TEST_ASSERT_EQUAL(0, plan.skipped);

    // Every waypoint must stay clear of the no-go zone sitting on the edge.
    for (const Point& p : plan.path) {
        TEST_ASSERT_FALSE(touchesNoGo(m, p, pp));
    }
}

void test_planner_large_map_switches_to_100mm_cells() {
    MapData m;
    Zone huge;
    huge.id = 1;
    huge.name = "Hall";
    huge.type = ZoneType::Clean;
    huge.poly = {{0, 0}, {7500, 0}, {7500, 2500}, {0, 2500}};
    m.zones = {huge};

    Plan plan = planCoverage(m, {1}, {400, 400}, {400, 400});
    TEST_ASSERT_EQUAL_STRING("", plan.error.c_str());
    TEST_ASSERT_FLOAT_WITHIN(0.1, 100.0, plan.cellUsed);
    TEST_ASSERT_TRUE(plan.lanes >= 5);
}

void test_protocol_and_map_sync_roundtrip() {
    std::string json =
        "{\"t\":\"map.sync\",\"map\":{\"id\":\"m1\",\"name\":\"Home\",\"version\":4,"
        "\"workAreas\":[{\"id\":\"a1\",\"name\":\"Living\",\"cleanByDefault\":true,"
        "\"poly\":[[0,0],[2000,0],[2000,2000],[0,2000]]}],"
        "\"noGoZones\":[{\"id\":\"n1\",\"name\":\"Rug\",\"poly\":[[300,300],[700,300],[700,700],[300,700]]}],"
        "\"channels\":[{\"id\":\"c1\",\"name\":\"Door\",\"widthMm\":400,\"polyline\":[[1900,500],[2500,500]]}]}}";

    proto::InboundMessage msg;
    std::string err;
    TEST_ASSERT_TRUE_MESSAGE(proto::parseInbound(json, msg, err), err.c_str());
    TEST_ASSERT_TRUE(msg.type == proto::InboundType::MapSync);
    TEST_ASSERT_TRUE(msg.hasMap);
    TEST_ASSERT_EQUAL(4, msg.syncedMap.version);
    TEST_ASSERT_EQUAL(2, msg.syncedMap.zones.size());
    TEST_ASSERT_EQUAL(1, msg.syncedMap.channels.size());

    proto::TelemetryMessage tele;
    tele.pose = {100.5, -20.0, 1.234};
    tele.batteryPercent = 91;
    tele.oiMode = "safe";
    tele.recKind = RecordKind::Boundary;
    tele.recCount = 12;
    tele.recClosable = true;
    std::string encoded = proto::encodeTelemetry(tele);
    TEST_ASSERT_NOT_NULL(std::strstr(encoded.c_str(), "\"bat\":91"));
    TEST_ASSERT_NOT_NULL(std::strstr(encoded.c_str(), "\"closable\":true"));
    TEST_ASSERT_NOT_NULL(std::strstr(encoded.c_str(), "\"sleep\":{\"min\":30,\"bat\":25}"));
}

void test_protocol_sleep_settings() {
    proto::InboundMessage msg;
    std::string err;
    TEST_ASSERT_TRUE(proto::parseInbound("{\"t\":\"sleep.set\",\"min\":60,\"bat\":40}", msg, err));
    TEST_ASSERT_TRUE(msg.type == proto::InboundType::SleepSet);
    TEST_ASSERT_EQUAL(60, msg.sleep.awakeMinutes);
    TEST_ASSERT_EQUAL(40, msg.sleep.minBatteryPercent);
    // Half a message must not change the other value.
    TEST_ASSERT_FALSE(proto::parseInbound("{\"t\":\"sleep.set\",\"min\":60}", msg, err));
}

void test_protocol_tag_scan() {
    proto::InboundMessage msg;
    std::string err;
    TEST_ASSERT_TRUE(proto::parseInbound("{\"t\":\"tag.scan\",\"on\":true}", msg, err));
    TEST_ASSERT_TRUE(msg.type == proto::InboundType::TagScan);
    TEST_ASSERT_TRUE(msg.tagScanOn);

    proto::TagScanMessage scan;
    TEST_ASSERT_EQUAL_STRING("{\"t\":\"tag\",\"running\":false,\"paused\":false,\"devices\":[]}",
                             proto::encodeTagScan(scan).c_str());
    scan.running = true;
    scan.devices = {{4, "named", "Fresh 'n Rebel B.V.", -64, 1200, "accessory", "D4:12:AB:00:11:22", 2, true},
                    {5, "unknown", "", -80, 0, "airtag", "C0:00:00:00:00:01"}};
    TEST_ASSERT_EQUAL_STRING(
        "{\"t\":\"tag\",\"running\":true,\"paused\":false,\"devices\":["
        "{\"id\":4,\"kind\":\"named\",\"name\":\"Fresh 'n Rebel B.V.\",\"rssi\":-64,\"age\":1200,\"model\":\"accessory\","
        "\"mac\":\"D4:12:AB:00:11:22\",\"bat\":2,\"away\":true},"
        "{\"id\":5,\"kind\":\"unknown\",\"name\":\"\",\"rssi\":-80,\"age\":0,\"model\":\"airtag\","
        "\"mac\":\"C0:00:00:00:00:01\",\"away\":false}]}",
        proto::encodeTagScan(scan).c_str());
}

void test_odometry_gyro_fusion() {
    Odometry o;
    o.reset();
    o.updateWithGyro(0, 0, 0.0, 0.9);
    // Encoders say straight (0 rad), gyro says +0.2 rad -> fused ~0.18 rad.
    o.updateWithGyro(1000, 1000, 0.2, 0.9);
    TEST_ASSERT_FLOAT_WITHIN(0.01, 0.18, o.pose().theta);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_recorder_boundary_sample_erase_and_close);
    RUN_TEST(test_recorder_rejects_self_crossing_and_small_area);
    RUN_TEST(test_recorder_channel_validation);
    RUN_TEST(test_planner_two_rooms_via_channel_and_no_lanes_outside);
    RUN_TEST(test_planner_large_map_switches_to_100mm_cells);
    RUN_TEST(test_protocol_and_map_sync_roundtrip);
    RUN_TEST(test_protocol_sleep_settings);
    RUN_TEST(test_protocol_tag_scan);
    RUN_TEST(test_odometry_gyro_fusion);
    return UNITY_END();
}
