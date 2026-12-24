// Native tests for the latched emergency stop.
// Run with: pio test -e native
#include <unity.h>

#include "EStop.h"

void setUp() {}
void tearDown() {}

void test_drive_allowed_before_any_stop() {
    EStopLatch e;
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, 1000));
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, 1050));
}

void test_held_joystick_cannot_restart_the_robot() {
    EStopLatch e;
    uint32_t now = 1000;
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, now));
    e.engage();
    for (int i = 0; i < 40; ++i) {
        now += 50;
        TEST_ASSERT_FALSE(e.allowDrive({100, 100}, now));
    }
    e.release();
    // Still the same held joystick: ignored until it is let go.
    TEST_ASSERT_FALSE(e.allowDrive({100, 100}, now += 50));
    TEST_ASSERT_FALSE(e.allowDrive({100, 100}, now += 50));
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, now += 400));
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, now += 50));
}

void test_centered_joystick_counts_as_let_go() {
    EStopLatch e;
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, 1000));
    e.engage();
    e.release();
    TEST_ASSERT_TRUE(e.allowDrive({0, 0}, 1050));
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, 1100));
}

void test_letting_go_does_not_release_the_stop() {
    EStopLatch e;
    e.engage();
    TEST_ASSERT_FALSE(e.allowDrive({0, 0}, 1000));
    TEST_ASSERT_FALSE(e.allowDrive({100, 100}, 5000));
    TEST_ASSERT_TRUE(e.engaged());
}

void test_app_stop_ignores_a_held_joystick_without_latching() {
    EStopLatch e;
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, 1000));
    e.ignoreHeldDrive();
    TEST_ASSERT_FALSE(e.engaged());
    TEST_ASSERT_FALSE(e.allowDrive({100, 100}, 1050));
    TEST_ASSERT_TRUE(e.allowDrive({0, 0}, 1100));
    TEST_ASSERT_TRUE(e.allowDrive({100, 100}, 1150));
}

void test_commands_that_start_motion() {
    using proto::InboundType;
    TEST_ASSERT_TRUE(EStopLatch::startsMotion(InboundType::Dock));
    TEST_ASSERT_TRUE(EStopLatch::startsMotion(InboundType::MapStart));
    TEST_ASSERT_TRUE(EStopLatch::startsMotion(InboundType::RecStart));
    TEST_ASSERT_TRUE(EStopLatch::startsMotion(InboundType::RunStart));
    TEST_ASSERT_FALSE(EStopLatch::startsMotion(InboundType::Stop));
    TEST_ASSERT_FALSE(EStopLatch::startsMotion(InboundType::RunStop));
    TEST_ASSERT_FALSE(EStopLatch::startsMotion(InboundType::MapSync));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_drive_allowed_before_any_stop);
    RUN_TEST(test_held_joystick_cannot_restart_the_robot);
    RUN_TEST(test_centered_joystick_counts_as_let_go);
    RUN_TEST(test_letting_go_does_not_release_the_stop);
    RUN_TEST(test_app_stop_ignores_a_held_joystick_without_latching);
    RUN_TEST(test_commands_that_start_motion);
    return UNITY_END();
}
