#include <unity.h>

#include "SleepKeeper.h"

using Step = SleepKeeper::Step;

static const uint32_t kUnusedMs = SleepSettings{}.awakeMinutes * 60000UL;

void setUp() {}
void tearDown() {}

static SleepKeeper::Input awake() {
    SleepKeeper::Input in;
    in.connected = true;
    in.batteryPercent = 80;
    return in;
}

static void test_stays_awake_while_in_use() {
    SleepKeeper k;
    k.used(0);
    TEST_ASSERT_TRUE(k.update(60000, awake()) == Step::None);
    TEST_ASSERT_TRUE(k.update(SleepKeeper::kStayAwakeEveryMs, awake()) == Step::StayAwake);
    TEST_ASSERT_TRUE(k.update(SleepKeeper::kStayAwakeEveryMs + 1000, awake()) == Step::None);
    TEST_ASSERT_TRUE(k.update(2 * SleepKeeper::kStayAwakeEveryMs, awake()) == Step::StayAwake);
}

static void test_may_sleep_when_unused_or_battery_low() {
    SleepKeeper k;
    k.used(0);
    TEST_ASSERT_TRUE(k.update(kUnusedMs, awake()) == Step::None);
    k.used(kUnusedMs);
    auto low = awake();
    low.batteryPercent = SleepSettings{}.minBatteryPercent - 1;
    TEST_ASSERT_TRUE(k.update(kUnusedMs + 1, low) == Step::None);
    TEST_ASSERT_TRUE(k.update(kUnusedMs + 1, awake()) == Step::StayAwake);
}

static void test_never_interferes() {
    const uint32_t t = SleepKeeper::kStayAwakeEveryMs * 2;
    for (int i = 0; i < 4; ++i) {
        SleepKeeper k;
        auto in = awake();
        if (i == 0) in.busy = true;
        if (i == 1) in.moving = true;
        if (i == 2) in.charging = true;
        if (i == 3) in.connected = false;
        TEST_ASSERT_TRUE(k.update(t, in) == Step::None);
    }
}

// Seek Dock and the robot's own cleaning can stand still for a moment. Safe mode would end them.
static void test_waits_after_moving() {
    SleepKeeper k;
    const uint32_t t = SleepKeeper::kStayAwakeEveryMs * 2;
    auto in = awake();
    in.moving = true;
    k.update(t, in);
    TEST_ASSERT_TRUE(k.update(t + SleepKeeper::kStandStillMs - 1, awake()) == Step::None);
    TEST_ASSERT_TRUE(k.update(t + SleepKeeper::kStandStillMs, awake()) == Step::StayAwake);
}

static void test_wakes_a_few_times_until_used_again() {
    SleepKeeper k;
    auto in = awake();
    in.silent = true;
    uint32_t t = 1000;
    for (int i = 0; i < SleepKeeper::kMaxWakeTries; ++i, t += SleepKeeper::kWakeEveryMs) {
        TEST_ASSERT_TRUE(k.update(t, in) == Step::Wake);
        TEST_ASSERT_TRUE(k.update(t + 1, in) == Step::None);
    }
    TEST_ASSERT_TRUE(k.update(t, in) == Step::None);
    k.used(t);
    TEST_ASSERT_TRUE(k.update(t, in) == Step::Wake);
}

static void test_lets_it_sleep_when_unused() {
    SleepKeeper k;
    auto in = awake();
    in.silent = true;
    TEST_ASSERT_TRUE(k.update(kUnusedMs, in) == Step::None);
}

static void test_follows_the_settings() {
    SleepKeeper k;
    k.configure(SleepSettings::limited(60, 50));
    k.used(0);
    TEST_ASSERT_TRUE(k.wantsAwake(59 * 60000UL, 50));
    TEST_ASSERT_FALSE(k.wantsAwake(60 * 60000UL, 50));
    TEST_ASSERT_FALSE(k.wantsAwake(0, 49));
}

// "Off" only stops keeping it awake. Touching the screen must still wake the robot.
static void test_off_still_wakes_on_use() {
    SleepKeeper k;
    k.configure(SleepSettings::limited(0, 25));
    k.used(500000);
    TEST_ASSERT_TRUE(k.update(500000 + SleepKeeper::kStayAwakeEveryMs, awake()) == Step::None);
    auto in = awake();
    in.silent = true;
    TEST_ASSERT_TRUE(k.update(500000 + SleepKeeper::kWakeAfterUseMs, in) == Step::None);
    TEST_ASSERT_TRUE(k.update(500001, in) == Step::Wake);
}

static void test_limits_the_settings() {
    const auto low = SleepSettings::limited(-5, 0);
    TEST_ASSERT_EQUAL(0, low.awakeMinutes);
    TEST_ASSERT_EQUAL(10, low.minBatteryPercent);
    const auto high = SleepSettings::limited(9999, 200);
    TEST_ASSERT_EQUAL(480, high.awakeMinutes);
    TEST_ASSERT_EQUAL(90, high.minBatteryPercent);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_stays_awake_while_in_use);
    RUN_TEST(test_may_sleep_when_unused_or_battery_low);
    RUN_TEST(test_never_interferes);
    RUN_TEST(test_waits_after_moving);
    RUN_TEST(test_wakes_a_few_times_until_used_again);
    RUN_TEST(test_lets_it_sleep_when_unused);
    RUN_TEST(test_follows_the_settings);
    RUN_TEST(test_off_still_wakes_on_use);
    RUN_TEST(test_limits_the_settings);
    return UNITY_END();
}