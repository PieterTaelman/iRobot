// Native tests for the stop that repeats until the robot stands still.
// Run with: pio test -e native
#include <unity.h>

#include "StopSequence.h"

using Step = StopSequence::Step;

void setUp() {}
void tearDown() {}

namespace {

struct Robot {
    StopSequence stop;
    uint32_t now = 10000;
    int sends = 0;
    int warnings = 0;
    bool writeWorks = true;

    /// Runs the loop for `ms`; returns true when the stop finished.
    bool run(uint32_t ms, StopSequence::Input in) {
        for (const uint32_t end = now + ms; now < end; now += 5) {
            switch (stop.update(now, in)) {
                case Step::Send:
                    ++sends;
                    stop.sent(writeWorks);
                    break;
                case Step::Warn: ++warnings; break;
                case Step::Finish: return true;
                case Step::None: break;
            }
        }
        return false;
    }
};

constexpr StopSequence::Input kMoving{true, true, 0};
constexpr StopSequence::Input kStill{true, true, 1000};
constexpr StopSequence::Input kNoSensors{true, false, 0};
constexpr StopSequence::Input kUnplugged{false, false, 0};

}  // namespace

void test_nothing_is_sent_without_a_stop() {
    Robot r;
    TEST_ASSERT_FALSE(r.run(5000, kMoving));
    TEST_ASSERT_EQUAL(0, r.sends);
}

void test_first_message_goes_out_at_once() {
    Robot r;
    r.stop.begin(r.now);
    TEST_ASSERT_TRUE(r.stop.update(r.now, kMoving) == Step::Send);
}

void test_keeps_sending_and_warns_once_while_the_robot_moves() {
    Robot r;
    r.stop.begin(r.now);
    TEST_ASSERT_FALSE(r.run(20000, kMoving));
    TEST_ASSERT_TRUE(r.stop.active());
    TEST_ASSERT_GREATER_THAN(300, r.sends);
    TEST_ASSERT_EQUAL(1, r.warnings);
    TEST_ASSERT_TRUE(r.run(1000, kStill));
    TEST_ASSERT_FALSE(r.stop.active());
}

void test_a_robot_that_stands_still_gets_a_few_messages() {
    Robot r;
    r.stop.begin(r.now);
    TEST_ASSERT_TRUE(r.run(1000, kStill));
    TEST_ASSERT_EQUAL(StopSequence::kMinRounds, r.sends);
    TEST_ASSERT_EQUAL(0, r.warnings);
}

void test_lost_messages_do_not_count() {
    Robot r;
    r.writeWorks = false;
    r.stop.begin(r.now);
    TEST_ASSERT_FALSE(r.run(5000, kStill));
    r.writeWorks = true;
    TEST_ASSERT_TRUE(r.run(1000, kStill));
}

void test_without_sensor_data_it_sends_longer_and_then_ends() {
    Robot r;
    r.stop.begin(r.now);
    TEST_ASSERT_TRUE(r.run(5000, kNoSensors));
    TEST_ASSERT_EQUAL(StopSequence::kBlindRounds, r.sends);
}

void test_waits_for_the_cable_to_come_back() {
    Robot r;
    r.stop.begin(r.now);
    TEST_ASSERT_FALSE(r.run(5000, kUnplugged));
    TEST_ASSERT_EQUAL(0, r.sends);
    TEST_ASSERT_TRUE(r.stop.update(r.now, kNoSensors) == Step::Send);
}

void test_a_new_command_ends_the_stop() {
    Robot r;
    r.stop.begin(r.now);
    r.run(100, kMoving);
    r.stop.cancel();
    const int before = r.sends;
    r.run(1000, kMoving);
    TEST_ASSERT_EQUAL(before, r.sends);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_nothing_is_sent_without_a_stop);
    RUN_TEST(test_first_message_goes_out_at_once);
    RUN_TEST(test_keeps_sending_and_warns_once_while_the_robot_moves);
    RUN_TEST(test_a_robot_that_stands_still_gets_a_few_messages);
    RUN_TEST(test_lost_messages_do_not_count);
    RUN_TEST(test_without_sensor_data_it_sends_longer_and_then_ends);
    RUN_TEST(test_waits_for_the_cable_to_come_back);
    RUN_TEST(test_a_new_command_ends_the_stop);
    return UNITY_END();
}
