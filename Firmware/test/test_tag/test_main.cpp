// Native tests for recognising the dog's tag and measuring its signal.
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

void test_signal_stats() {
    SignalStats s;
    TEST_ASSERT_EQUAL(0, s.percentile(50));
    for (int rssi = -100; rssi < -50; ++rssi) s.add(rssi);  // 50 measurements
    TEST_ASSERT_EQUAL(50, s.count());
    TEST_ASSERT_EQUAL(-100, s.percentile(0));
    TEST_ASSERT_EQUAL(-96, s.percentile(10));
    TEST_ASSERT_EQUAL(-76, s.percentile(50));
    TEST_ASSERT_EQUAL(-51, s.percentile(100));
    s.clear();
    TEST_ASSERT_EQUAL(0, s.count());
    s.add(-200);
    s.add(10);
    TEST_ASSERT_EQUAL(SignalStats::kWeakest, s.percentile(0));
    TEST_ASSERT_EQUAL(SignalStats::kStrongest, s.percentile(100));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_find_my_frames);
    RUN_TEST(test_brand_as_read_from_the_real_tag);
    RUN_TEST(test_new_address_is_asked_once_and_then_followed);
    RUN_TEST(test_tag_is_found_again_after_an_address_change);
    RUN_TEST(test_other_tags_are_left_alone);
    RUN_TEST(test_failed_checks_wait_longer_each_time_but_never_stop);
    RUN_TEST(test_strongest_fresh_signal_goes_first);
    RUN_TEST(test_weak_signal_is_not_asked);
    RUN_TEST(test_list_stays_small_and_drops_the_oldest);
    RUN_TEST(test_signal_stats);
    return UNITY_END();
}
