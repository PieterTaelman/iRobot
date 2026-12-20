// Run with: pio test -e native   (no robot needed)
#include <unity.h>

#include <string>
#include <vector>

#include "Banner.h"
#include "Drive.h"
#include "OIStream.h"
#include "Sensors.h"

namespace {

std::vector<uint8_t> sampleSensors() {
    std::vector<uint8_t> d(80, 0);
    // Battery values from the Step 0 log: 142 3 -> 0 59 92 254 254 18 4 215 5 68
    const uint8_t battery[] = {0, 59, 92, 254, 254, 18, 4, 215, 5, 68};
    for (int i = 0; i < 10; ++i) d[16 + i] = battery[i];
    d[0] = 0x02;               // bump left
    d[11] = 0x04;              // DOCK/HOME button
    d[12] = 0xFF; d[13] = 0xF6;  // distance -10
    d[40] = 1;                 // OI mode Passive
    d[52] = 0xFF; d[53] = 0xFE;  // left encoder 65534
    d[54] = 0x01; d[55] = 0x00;  // right encoder 256
    d[79] = 0x02;              // stasis disabled
    return d;
}

std::vector<uint8_t> makeFrame(const std::vector<uint8_t>& data) {
    std::vector<uint8_t> f = {19, static_cast<uint8_t>(data.size() + 1), 100};
    f.insert(f.end(), data.begin(), data.end());
    uint8_t sum = 0;
    for (uint8_t b : f) sum += b;
    f.push_back(static_cast<uint8_t>(-sum));
    return f;
}

struct Capture {
    OIStreamParser p;
    std::vector<std::vector<uint8_t>> frames;
    std::vector<std::string> lines;
    Capture() {
        p.onFrame([this](const uint8_t* d, size_t n) { frames.emplace_back(d, d + n); });
        p.onLine([this](const std::string& l) { lines.push_back(l); });
    }
    void feed(const std::vector<uint8_t>& v) { p.feed(v.data(), v.size()); }
    void feed(const std::string& s) { p.feed(reinterpret_cast<const uint8_t*>(s.data()), s.size()); }
};

}  // namespace

void setUp() {}
void tearDown() {}

void test_frame_ok() {
    Capture c;
    c.feed(makeFrame(sampleSensors()));
    TEST_ASSERT_EQUAL(1, c.frames.size());
    TEST_ASSERT_EQUAL(81, c.frames[0].size());
    TEST_ASSERT_EQUAL(100, c.frames[0][0]);
    TEST_ASSERT_EQUAL(0, c.p.checksumErrors);
    TEST_ASSERT_EQUAL(0, c.lines.size());
}

void test_bad_checksum_is_not_a_frame() {
    Capture c;
    auto f = makeFrame(sampleSensors());
    f.back() ^= 0x55;
    c.feed(f);
    c.feed(makeFrame(sampleSensors()));  // the next good frame still parses
    TEST_ASSERT_EQUAL(1, c.frames.size());
    TEST_ASSERT_TRUE(c.p.checksumErrors >= 1);
}

void test_text_between_frames_byte_by_byte() {
    Capture c;
    std::vector<uint8_t> all;
    std::string t1 = "hello robot\r\n", t2 = "world\n";
    all.insert(all.end(), t1.begin(), t1.end());
    auto f = makeFrame(sampleSensors());
    all.insert(all.end(), f.begin(), f.end());
    all.insert(all.end(), t2.begin(), t2.end());
    all.insert(all.end(), f.begin(), f.end());
    for (uint8_t b : all) c.p.feed(&b, 1);
    TEST_ASSERT_EQUAL(2, c.frames.size());
    TEST_ASSERT_EQUAL(2, c.lines.size());
    TEST_ASSERT_EQUAL_STRING("hello robot", c.lines[0].c_str());
    TEST_ASSERT_EQUAL_STRING("world", c.lines[1].c_str());
}

void test_decode_sensors() {
    auto d = sampleSensors();
    SensorData s{};
    TEST_ASSERT_TRUE(decodeSensors(d.data(), d.size(), s));
    TEST_ASSERT_EQUAL(0, s.chargingState);
    TEST_ASSERT_EQUAL(15196, s.voltage);
    TEST_ASSERT_EQUAL(-258, s.current);
    TEST_ASSERT_EQUAL(18, s.temperature);
    TEST_ASSERT_EQUAL(1239, s.charge);
    TEST_ASSERT_EQUAL(1348, s.capacity);
    TEST_ASSERT_EQUAL(1, s.oiMode);
    TEST_ASSERT_EQUAL(-10, s.distance);
    TEST_ASSERT_EQUAL(65534, s.leftEncoder);
    TEST_ASSERT_EQUAL(256, s.rightEncoder);
    TEST_ASSERT_EQUAL(4, s.buttons);
    TEST_ASSERT_EQUAL(2, s.stasis);
    TEST_ASSERT_FALSE(decodeSensors(d.data(), 79, s));

    std::string j = sensorsToJson(s);
    TEST_ASSERT_TRUE(j.find("15.20 V (15196 mV)") != std::string::npos);
    TEST_ASSERT_TRUE(j.find("Passive (1)") != std::string::npos);
    TEST_ASSERT_TRUE(j.find("DOCK/HOME") != std::string::npos);
    TEST_ASSERT_TRUE(j.find("\"92 %\"") != std::string::npos);
}

void test_banner() {
    BannerInfo b;
    TEST_ASSERT_FALSE(b.addLine("random debug text: 12"));  // before a banner: ignored
    const char* banner[] = {
        "2021-07-28-1711-L",
        "roomba-mobility/branches/v2.4.17:5958 CLEAN",
        "bootloader id: 31B8 4204 9191 3600",
        "robot-assembly: d / mobility-board-revision: rev-d / ui-board-revision: b",
        "audio: El Paso PP EU, language en-UK",
        "battery-current-zero 252",
    };
    for (const char* l : banner) TEST_ASSERT_TRUE(b.addLine(l));
    TEST_ASSERT_EQUAL_STRING("2021-07-28-1711-L", b.get("build").c_str());
    TEST_ASSERT_EQUAL_STRING("roomba-mobility", b.get("product").c_str());
    TEST_ASSERT_EQUAL_STRING("v2.4.17", b.get("version").c_str());
    TEST_ASSERT_EQUAL_STRING("5958", b.get("revision").c_str());
    TEST_ASSERT_EQUAL_STRING("CLEAN", b.get("build type").c_str());
    TEST_ASSERT_EQUAL_STRING("31B8 4204 9191 3600", b.get("bootloader id").c_str());
    TEST_ASSERT_EQUAL_STRING("d", b.get("robot-assembly").c_str());
    TEST_ASSERT_EQUAL_STRING("rev-d", b.get("mobility-board-revision").c_str());
    TEST_ASSERT_EQUAL_STRING("b", b.get("ui-board-revision").c_str());
    TEST_ASSERT_EQUAL_STRING("El Paso PP EU, language en-UK", b.get("audio").c_str());
    TEST_ASSERT_EQUAL_STRING("252", b.get("battery-current-zero").c_str());
    TEST_ASSERT_EQUAL(6, b.lines.size());
}

void test_drive_limits() {
    SensorData s{};
    DriveLimits lim;  // 300 mm/s
    std::string why;

    WheelSpeeds w = limitDrive({150, 150}, s, lim, why);
    TEST_ASSERT_EQUAL(150, w.left);
    TEST_ASSERT_EQUAL(150, w.right);
    TEST_ASSERT_EQUAL_STRING("", why.c_str());

    w = limitDrive({900, -900}, s, lim, why);  // clamped
    TEST_ASSERT_EQUAL(300, w.left);
    TEST_ASSERT_EQUAL(-300, w.right);

    s.bumpsWheeldrops = 0x02;  // bump left: no forward, reverse and spin allowed
    w = limitDrive({150, 150}, s, lim, why);
    TEST_ASSERT_TRUE(w == WheelSpeeds{});
    TEST_ASSERT_TRUE(why.find("bumper") != std::string::npos);
    w = limitDrive({-150, -150}, s, lim, why);
    TEST_ASSERT_EQUAL(-150, w.left);
    w = limitDrive({90, -90}, s, lim, why);
    TEST_ASSERT_EQUAL(90, w.left);

    s.bumpsWheeldrops = 0;
    s.cliffFrontRight = 1;  // cliff: same as bump
    w = limitDrive({150, 75}, s, lim, why);
    TEST_ASSERT_TRUE(w == WheelSpeeds{});

    s.cliffFrontRight = 0;
    s.bumpsWheeldrops = 0x08;  // wheel drop left: nothing moves
    w = limitDrive({-150, -150}, s, lim, why);
    TEST_ASSERT_TRUE(w == WheelSpeeds{});
    TEST_ASSERT_EQUAL_STRING("wheel lifted", why.c_str());
}

void test_drive_direct_bytes() {
    uint8_t b[5];
    driveDirectBytes({-200, 500}, b);  // left -200, right 500
    TEST_ASSERT_EQUAL(145, b[0]);
    TEST_ASSERT_EQUAL(0x01, b[1]);  // right 500 = 0x01F4
    TEST_ASSERT_EQUAL(0xF4, b[2]);
    TEST_ASSERT_EQUAL(0xFF, b[3]);  // left -200 = 0xFF38
    TEST_ASSERT_EQUAL(0x38, b[4]);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_frame_ok);
    RUN_TEST(test_bad_checksum_is_not_a_frame);
    RUN_TEST(test_text_between_frames_byte_by_byte);
    RUN_TEST(test_decode_sensors);
    RUN_TEST(test_banner);
    RUN_TEST(test_drive_limits);
    RUN_TEST(test_drive_direct_bytes);
    return UNITY_END();
}
