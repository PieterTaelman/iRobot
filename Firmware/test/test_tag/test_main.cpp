// Native tests for recognising Bluetooth tags and following their signal.
// Run with: pio test -e native
#include <unity.h>

#include <string>

#include "TagFinder.h"

using namespace tag;

void setUp() {}
void tearDown() {}

void test_find_my_frames() {
    const uint8_t shortFrame[] = {0x4C, 0x00, 0x12, 0x02, 0x24, 0x03};
    uint8_t longFrame[29] = {0x4C, 0x00, 0x12, 0x19, 0x10};
    const uint8_t otherApple[] = {0x4C, 0x00, 0x10, 0x05, 0x01};
    const uint8_t otherCompany[] = {0x4D, 0x00, 0x12, 0x19, 0x10};
    TEST_ASSERT_TRUE(findMyFrame(shortFrame, sizeof(shortFrame)) == Frame::Short);
    TEST_ASSERT_TRUE(findMyFrame(longFrame, sizeof(longFrame)) == Frame::Long);
    TEST_ASSERT_TRUE(findMyFrame(otherApple, sizeof(otherApple)) == Frame::None);
    TEST_ASSERT_TRUE(findMyFrame(otherCompany, sizeof(otherCompany)) == Frame::None);
    TEST_ASSERT_TRUE(findMyFrame(shortFrame, 3) == Frame::None);
    TEST_ASSERT_TRUE(findMyFrame(nullptr, 0) == Frame::None);
}

void test_model_comes_from_the_status_byte() {
    const auto model = [](uint8_t status) {
        const uint8_t data[] = {0x4C, 0x00, 0x12, 0x02, status, 0x03};
        return findMyModel(data, sizeof(data));
    };
    TEST_ASSERT_TRUE(model(0x00) == Model::AppleDevice);
    TEST_ASSERT_TRUE(model(0x10) == Model::AirTag);
    TEST_ASSERT_TRUE(model(0x24) == Model::Accessory);
    TEST_ASSERT_TRUE(model(0xF0) == Model::AirPods);  // the highest bits are the battery
    const uint8_t noStatus[] = {0x4C, 0x00, 0x12, 0x00};
    TEST_ASSERT_TRUE(findMyModel(noStatus, sizeof(noStatus)) == Model::Accessory);
}

void test_battery_and_away_from_the_message() {
    const uint8_t nearPhone[] = {0x4C, 0x00, 0x12, 0x02, 0xA4, 0x03};
    const uint8_t awayFromPhone[29] = {0x4C, 0x00, 0x12, 0x19, 0x10};
    const uint8_t noStatus[] = {0x4C, 0x00, 0x12, 0x00};
    TEST_ASSERT_EQUAL_INT(2, findMyAdvert(nearPhone, sizeof(nearPhone)).battery);
    TEST_ASSERT_FALSE(findMyAdvert(nearPhone, sizeof(nearPhone)).away);
    TEST_ASSERT_EQUAL_INT(0, findMyAdvert(awayFromPhone, sizeof(awayFromPhone)).battery);
    TEST_ASSERT_TRUE(findMyAdvert(awayFromPhone, sizeof(awayFromPhone)).away);
    TEST_ASSERT_EQUAL_INT(-1, findMyAdvert(noStatus, sizeof(noStatus)).battery);
}

void test_list_keeps_the_address_and_the_last_message() {
    Tracker t;
    t.seen(0xD412AB001122ULL, -50, 1000, {Model::AirTag, 0, false});
    t.seen(0xD412AB001122ULL, -50, 2000, {Model::AirTag, 2, true});
    std::array<Nearby, Tracker::kMaxNearby> list;
    TEST_ASSERT_EQUAL_UINT32(1, t.nearby(2000, list));
    TEST_ASSERT_EQUAL_STRING("D4:12:AB:00:11:22", addressText(list[0].address).c_str());
    TEST_ASSERT_EQUAL_INT(2, list[0].advert.battery);
    TEST_ASSERT_TRUE(list[0].advert.away);
}

void test_brand_as_read_from_the_real_tag() {
    std::string brand = "Fresh \xE2\x80\x99n Rebel B.V.";
    brand.resize(64, '\0');
    TEST_ASSERT_TRUE(isRebelBrand(brand));
    TEST_ASSERT_FALSE(isRebelBrand("Chipolo"));
    TEST_ASSERT_FALSE(isRebelBrand(""));
}

void test_new_address_is_asked_once_and_then_followed() {
    Tracker t;
    uint64_t a = 0;
    TEST_ASSERT_TRUE(t.seen(1, -60, 1000) == Verdict::Unknown);
    TEST_ASSERT_TRUE(t.nextToCheck(1000, a));
    TEST_ASSERT_TRUE(a == 1);
    t.checked(1, CheckResult::Ours, 1500);
    TEST_ASSERT_TRUE(t.seen(1, -70, 2000) == Verdict::Ours);
    TEST_ASSERT_FALSE(t.nextToCheck(2000, a));
}

void test_tag_is_found_again_after_an_address_change() {
    Tracker t;
    uint64_t a = 0;
    t.seen(1, -60, 1000);
    t.checked(1, CheckResult::Ours, 1500);
    t.seen(2, -60, 900000);
    TEST_ASSERT_TRUE(t.nextToCheck(900000, a));
    TEST_ASSERT_TRUE(a == 2);
    t.checked(2, CheckResult::Ours, 901000);
    TEST_ASSERT_EQUAL(2, t.recognised());
}

void test_other_tags_are_left_alone() {
    Tracker t;
    uint64_t a = 0;
    t.seen(7, -50, 1000);
    t.checked(7, CheckResult::Other, 1500);
    TEST_ASSERT_TRUE(t.seen(7, -50, 60000) == Verdict::Other);
    TEST_ASSERT_FALSE(t.nextToCheck(60000, a));
    TEST_ASSERT_EQUAL(0, t.recognised());
}

void test_failed_checks_wait_longer_each_time_but_never_stop() {
    Tracker t;
    uint64_t a = 0;
    uint32_t now = 1000;
    uint32_t wait = Tracker::kRetryMs;
    for (int i = 0; i < 10; ++i) {
        t.seen(3, -60, now);
        TEST_ASSERT_TRUE(t.nextToCheck(now, a));
        t.checked(3, CheckResult::Failed, now);
        t.seen(3, -60, now + wait - 1);
        TEST_ASSERT_FALSE(t.nextToCheck(now + wait - 1, a));
        now += wait;
        if (i < Tracker::kMaxDoublings) wait *= 2;
    }
}

void test_failed_tag_is_tried_again_soon_when_it_comes_closer() {
    Tracker t;
    uint64_t a = 0;
    t.seen(3, -80, 1000);
    t.checked(3, CheckResult::Failed, 1000);
    t.seen(3, -80 + Tracker::kCloserDb, 2000);
    TEST_ASSERT_FALSE(t.nextToCheck(2000, a));
    t.seen(3, -80 + Tracker::kCloserDb - 1, 7000);
    TEST_ASSERT_FALSE(t.nextToCheck(7000, a));
    t.seen(3, -80 + Tracker::kCloserDb, 7000);
    TEST_ASSERT_TRUE(t.nextToCheck(7000, a));
}

void test_accessory_goes_before_a_stronger_phone() {
    Tracker t;
    uint64_t a = 0;
    t.seen(1, -40, 1000, {Model::AppleDevice});
    t.seen(2, -75, 1000, {Model::Accessory});
    TEST_ASSERT_TRUE(t.nextToCheck(1000, a));
    TEST_ASSERT_TRUE(a == 2);
    t.checked(2, CheckResult::Ours, 1000);
    TEST_ASSERT_TRUE(t.nextToCheck(1000, a));
    TEST_ASSERT_TRUE(a == 1);
}

void test_new_scan_keeps_the_brand_and_the_number() {
    Tracker t;
    std::array<Nearby, Tracker::kMaxNearby> list;
    t.seen(1, -60, 1000);
    t.checked(1, CheckResult::Ours, 1000, "Fresh");
    t.nearby(1000, list);
    const uint32_t id = list[0].id;
    TEST_ASSERT_TRUE(id > 0xFFFF && id <= 0x7FFFFFFF);

    t.newScan();
    TEST_ASSERT_EQUAL(0, t.recognised());
    TEST_ASSERT_TRUE(t.seen(1, -60, 9000) == Verdict::Ours);
    t.seen(1, -60, 9500);
    TEST_ASSERT_EQUAL(1, t.recognised());
    t.nearby(9500, list);
    TEST_ASSERT_EQUAL_STRING("Fresh", list[0].brand);
    TEST_ASSERT_EQUAL(id, list[0].id);
    TEST_ASSERT_TRUE(Tracker::idOf(2) != id);
}

void test_strongest_fresh_signal_goes_first() {
    Tracker t;
    uint64_t a = 0;
    t.seen(1, -40, 1000);  // strong, but not heard any more at the time of the check
    t.seen(2, -80, 9000);
    t.seen(3, -60, 9000);
    t.seen(4, -95, 9000);
    TEST_ASSERT_TRUE(t.nextToCheck(9000, a));
    TEST_ASSERT_TRUE(a == 3);
}

void test_weak_signal_is_not_asked() {
    Tracker t;
    uint64_t a = 0;
    t.seen(4, Tracker::kMinCheckRssi - 1, 1000);
    TEST_ASSERT_FALSE(t.nextToCheck(1000, a));
}

void test_list_stays_small_and_drops_the_oldest() {
    Tracker t;
    t.seen(1, -60, 0);
    t.checked(1, CheckResult::Ours, 0);
    for (uint32_t i = 0; i < 200; ++i) {
        t.seen(1000 + i, -90, 1000 + i);
        t.seen(1, -60, 1000 + i);
    }
    TEST_ASSERT_EQUAL(Tracker::kMaxKnown, t.known());
    TEST_ASSERT_TRUE(t.seen(1, -60, 2000) == Verdict::Ours);
}

void test_nearby_puts_our_tag_first_with_its_name() {
    Tracker t;
    std::array<Nearby, Tracker::kMaxNearby> list;
    t.seen(1, -80, 1000);
    t.checked(1, CheckResult::Ours, 1000, std::string("Fresh \xE2\x80\x99n Rebel B.V.\0\0", 24));
    t.seen(2, -50, 1000);
    t.checked(2, CheckResult::Other, 1000, "Chipolo");
    t.seen(3, -40, 1000);
    TEST_ASSERT_EQUAL(3, t.nearby(2000, list));
    TEST_ASSERT_TRUE(list[0].verdict == Verdict::Ours);
    TEST_ASSERT_EQUAL_STRING("Fresh 'n Rebel B.V.", list[0].brand);
    TEST_ASSERT_TRUE(list[1].verdict == Verdict::Unknown);
    TEST_ASSERT_EQUAL_STRING("", list[1].brand);
    TEST_ASSERT_EQUAL_STRING("Chipolo", list[2].brand);
}

void test_nearby_shows_our_tag_once_and_forgets_silent_others() {
    Tracker t;
    std::array<Nearby, Tracker::kMaxNearby> list;
    t.seen(1, -60, 1000);
    t.checked(1, CheckResult::Ours, 1000, "Fresh");
    t.seen(2, -60, 1000);
    t.seen(3, -70, 5000);
    t.checked(3, CheckResult::Ours, 5000, "Fresh");
    // Much later the other tag is gone, but our tag still tells when it was last heard.
    TEST_ASSERT_EQUAL(1, t.nearby(5000 + Tracker::kNearbyMs, list));
    TEST_ASSERT_EQUAL(-70, list[0].rssi);
    TEST_ASSERT_EQUAL(5000, list[0].lastSeenMs);
}

void test_nearby_never_overflows() {
    Tracker t;
    std::array<Nearby, Tracker::kMaxNearby> list;
    for (int i = 0; i < 20; ++i) t.seen(100 + i, -90 + i, 1000);
    t.seen(1, -100, 1000);
    t.checked(1, CheckResult::Ours, 1000, std::string(60, 'x'));
    TEST_ASSERT_EQUAL(Tracker::kMaxNearby, t.nearby(1000, list));
    TEST_ASSERT_TRUE(list[0].verdict == Verdict::Ours);
    TEST_ASSERT_EQUAL(sizeof(list[0].brand) - 1, std::string(list[0].brand).size());
    TEST_ASSERT_EQUAL(-71, list[1].rssi);
}

void test_signal_is_smoothed_until_a_long_silence() {
    Tracker t;
    std::array<Nearby, Tracker::kMaxNearby> list;
    t.seen(1, -60, 1000);
    t.seen(1, -80, 2000);
    t.nearby(2000, list);
    TEST_ASSERT_EQUAL(-66, list[0].rssi);
    t.seen(1, -90, 2001 + Tracker::kSmoothMs);
    t.nearby(2001 + Tracker::kSmoothMs, list);
    TEST_ASSERT_EQUAL(-90, list[0].rssi);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_find_my_frames);
    RUN_TEST(test_battery_and_away_from_the_message);
    RUN_TEST(test_list_keeps_the_address_and_the_last_message);
    RUN_TEST(test_brand_as_read_from_the_real_tag);
    RUN_TEST(test_new_address_is_asked_once_and_then_followed);
    RUN_TEST(test_tag_is_found_again_after_an_address_change);
    RUN_TEST(test_other_tags_are_left_alone);
    RUN_TEST(test_failed_checks_wait_longer_each_time_but_never_stop);
    RUN_TEST(test_model_comes_from_the_status_byte);
    RUN_TEST(test_failed_tag_is_tried_again_soon_when_it_comes_closer);
    RUN_TEST(test_accessory_goes_before_a_stronger_phone);
    RUN_TEST(test_new_scan_keeps_the_brand_and_the_number);
    RUN_TEST(test_strongest_fresh_signal_goes_first);
    RUN_TEST(test_weak_signal_is_not_asked);
    RUN_TEST(test_list_stays_small_and_drops_the_oldest);
    RUN_TEST(test_nearby_puts_our_tag_first_with_its_name);
    RUN_TEST(test_nearby_shows_our_tag_once_and_forgets_silent_others);
    RUN_TEST(test_nearby_never_overflows);
    RUN_TEST(test_signal_is_smoothed_until_a_long_silence);
    return UNITY_END();
}
