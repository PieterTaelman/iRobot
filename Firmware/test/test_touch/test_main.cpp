// Native tests for the touch screen: the stop must always be reachable and never release by accident.
// Run with: pio test -e native
#include <unity.h>

#include "HomePosition.h"
#include "TouchScreen.h"

using namespace touchui;

void setUp() {}
void tearDown() {}

namespace {

constexpr Status kReady{false, false, true};
constexpr Status kMoving{false, true, false};
constexpr Status kStopped{true, false, false};

struct Finger {
    TouchScreen ui;
    uint32_t now = 10000;

    Action step(const Status& s, int x, int y, bool begin, uint32_t ms = 20) {
        now += ms;
        const TouchPoint p{x, y, begin};
        return ui.update(&p, 1, s, now);
    }
    Action none(const Status& s, uint32_t ms = 20) {
        now += ms;
        return ui.update(nullptr, 0, s, now);
    }
    Action tap(const Status& s, const Rect& r) {
        none(s);       // shows the page that the previous tap opened
        none(s, 500);  // past the page guard
        const Action down = step(s, r.x + r.w / 2, r.y + r.h / 2, true);
        if (down != Action::None) return down;
        return none(s);
    }
    void openRestart(const Status& s) {
        tap(s, kTabTools);
        tap(s, kNext);
    }
};

constexpr Rect kBeep = kLeftButton;
constexpr Rect kSetHome = kRightButton;
constexpr Rect kReset = kLeftButton;
constexpr Rect kWifi = kRightButton;

}  // namespace

void test_stop_bar_works_on_every_page() {
    Finger f;
    int pages = 0;
    for (const Tab& tab : kTabs) {
        f.tap(kReady, tab.rect);
        for (int i = 0; i < tab.pages; ++i, ++pages) {
            f.none(kReady);
            TEST_ASSERT_TRUE(f.ui.page() == static_cast<Page>(static_cast<int>(tab.first) + i));
            TEST_ASSERT_TRUE(f.step(kReady, 160, 210, true) == Action::Stop);
            f.none(kReady);
            // The printed circles below the screen are part of the bar.
            TEST_ASSERT_TRUE(f.step(kReady, 20, 270, true) == Action::Stop);
            f.none(kReady);
            f.tap(kReady, kNext);
        }
    }
    // No page is left out of the tabs.
    TEST_ASSERT_EQUAL(static_cast<int>(Page::ConfirmReset), pages);
    f.openRestart(kReady);
    f.tap(kReady, kReset);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::ConfirmReset);
    // Also right after a page change, when normal buttons are still ignored.
    TEST_ASSERT_TRUE(f.step(kReady, 300, 185, true) == Action::Stop);
}

void test_arrows_go_round_the_pages_of_the_tab() {
    Finger f;
    f.tap(kReady, kPrevious);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Position);
    f.tap(kReady, kNext);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Status);
    // Browsing fast works: the arrows do not wait for the page guard.
    for (int i = 0; i < 2; ++i) {
        f.step(kReady, 300, 60, true);
        TEST_ASSERT_TRUE(f.none(kReady) == Action::Click);
        f.none(kReady);
    }
    TEST_ASSERT_TRUE(f.ui.page() == Page::Position);
    // The same page is back after the robot moved.
    TEST_ASSERT_TRUE(f.tap(kMoving, kNext) == Action::Stop);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Position);
    // A question has no arrows.
    f.openRestart(kReady);
    f.tap(kReady, kReset);
    TEST_ASSERT_TRUE(f.tap(kReady, kNext) == Action::None);
    TEST_ASSERT_TRUE(f.ui.page() == Page::ConfirmReset);
}

void test_tag_buttons_only_work_on_the_tag_page() {
    Finger f;
    f.tap(kReady, kTabTag);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::TagSignal);
    TEST_ASSERT_TRUE(f.tap(kReady, kTagToggle) == Action::TagToggle);
    f.tap(kReady, kNext);
    TEST_ASSERT_TRUE(f.tap(kReady, kTagInside) == Action::TagInside);
    TEST_ASSERT_TRUE(f.tap(kReady, kTagOutside) == Action::TagOutside);
    f.tap(kReady, kPrevious);
    // Measuring needs no robot, but while the robot moves the same touch is a stop.
    TEST_ASSERT_TRUE(f.tap({false, false, false}, kTagToggle) == Action::TagToggle);
    TEST_ASSERT_TRUE(f.tap(kMoving, kTagToggle) == Action::Stop);
    f.tap(kReady, kTabHome);
    TEST_ASSERT_TRUE(f.tap(kReady, kTagToggle) == Action::None);
}

void test_whole_screen_stops_while_moving() {
    for (int y = 0; y < 280; y += 20) {
        for (int x = 0; x < 320; x += 20) {
            Finger f;
            TEST_ASSERT_TRUE(f.step(kMoving, x, y, true) == Action::Stop);
        }
    }
}

void test_finger_already_on_the_screen_stops_when_moving_starts() {
    Finger f;
    f.none(kReady, 500);
    f.step(kReady, 160, 100, true);
    TEST_ASSERT_TRUE(f.step(kMoving, 160, 100, false) == Action::Stop);
}

void test_second_finger_also_stops() {
    Finger f;
    f.none(kReady, 500);
    f.step(kReady, 50, 20, true);
    const TouchPoint two[] = {{50, 20, false}, {160, 210, true}};
    TEST_ASSERT_TRUE(f.ui.update(two, 2, kReady, f.now + 20) == Action::Stop);
}

void test_release_needs_a_full_hold() {
    Finger f;
    f.none(kStopped);
    f.none(kStopped, 500);
    TEST_ASSERT_TRUE(f.step(kStopped, 160, 160, true) == Action::None);
    TEST_ASSERT_TRUE(f.step(kStopped, 160, 160, false, 1400) == Action::None);
    TEST_ASSERT_TRUE(f.none(kStopped) == Action::None);  // lifted too early
    f.step(kStopped, 160, 160, true);
    TEST_ASSERT_TRUE(f.step(kStopped, 160, 160, false, 1500) == Action::ReleaseStop);
    // The same finger must not trigger anything else on the next page.
    TEST_ASSERT_TRUE(f.step(kReady, 160, 200, false) == Action::None);
    TEST_ASSERT_TRUE(f.none(kReady) == Action::None);
}

void test_touch_that_stopped_cannot_release() {
    Finger f;
    f.none(kMoving);
    TEST_ASSERT_TRUE(f.step(kMoving, 160, 160, true) == Action::Stop);
    for (int i = 0; i < 200; ++i) {
        TEST_ASSERT_TRUE(f.step(kStopped, 160, 160, false) == Action::None);
    }
}

void test_sliding_off_or_second_finger_cancels_release() {
    Finger f;
    f.none(kStopped);
    f.none(kStopped, 500);
    f.step(kStopped, 160, 160, true);
    f.step(kStopped, 160, 60, false, 500);
    TEST_ASSERT_TRUE(f.step(kStopped, 160, 160, false, 2000) == Action::None);
    f.none(kStopped);

    f.step(kStopped, 160, 160, true);
    const TouchPoint two[] = {{160, 160, false}, {180, 170, true}};
    f.ui.update(two, 2, kStopped, f.now += 500);
    TEST_ASSERT_TRUE(f.step(kStopped, 160, 160, false, 2000) == Action::None);
}

void test_reset_needs_confirmation() {
    Finger f;
    f.openRestart(kReady);
    TEST_ASSERT_TRUE(f.tap(kReady, kReset) == Action::Click);
    // A quick second tap lands on the new page and must not confirm.
    f.step(kReady, 200, 130, true);
    TEST_ASSERT_TRUE(f.none(kReady) == Action::None);
    TEST_ASSERT_TRUE(f.tap(kReady, kConfirm) == Action::SendReset);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Restart);
    f.tap(kReady, kReset);
    TEST_ASSERT_TRUE(f.tap(kReady, kCancel) == Action::Click);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Restart);
}

void test_tests_refused_when_not_ready() {
    Finger f;
    const Status notReady{};
    f.tap(notReady, kTabTools);
    TEST_ASSERT_TRUE(f.tap(notReady, kBeep) == Action::Refused);
    f.tap(notReady, kNext);
    TEST_ASSERT_TRUE(f.tap(notReady, kReset) == Action::Refused);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Restart);
    // An open question closes when the robot is no longer ready.
    f.tap(kReady, kReset);
    f.none(kReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::ConfirmReset);
    f.none(notReady);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Restart);
}

void test_wifi_setup_works_without_robot_but_asks_first() {
    Finger f;
    const Status noRobot{};
    f.openRestart(noRobot);
    TEST_ASSERT_TRUE(f.tap(noRobot, kWifi) == Action::Click);
    f.none(noRobot);
    TEST_ASSERT_TRUE(f.ui.page() == Page::ConfirmWifi);
    TEST_ASSERT_TRUE(f.tap(noRobot, kConfirm) == Action::WifiSetup);
    // The question closes when the robot starts to move.
    f.tap(noRobot, kWifi);
    f.none(noRobot);
    f.none(kMoving);
    f.none(noRobot);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Restart);
}

void test_set_home_asks_first() {
    Finger f;
    const Status noRobot{};
    f.tap(noRobot, kTabTools);
    TEST_ASSERT_TRUE(f.tap(noRobot, kSetHome) == Action::Click);
    f.none(noRobot);
    TEST_ASSERT_TRUE(f.ui.page() == Page::ConfirmHome);
    TEST_ASSERT_TRUE(f.tap(noRobot, kConfirm) == Action::SetHome);
    f.none(noRobot);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Actions);
    // The question closes when the robot starts to move.
    f.tap(noRobot, kSetHome);
    f.none(noRobot);
    f.none(kMoving);
    f.none(noRobot);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Actions);
}

void test_home_only_in_the_dock_and_standing_still() {
    HomeCheck c;
    c.freshSensors = true;
    c.charging = true;
    TEST_ASSERT_NULL(homeRefusal(c));
    c.charging = false;
    TEST_ASSERT_NOT_NULL(homeRefusal(c));
    c.charging = true;
    c.freshSensors = false;
    TEST_ASSERT_NOT_NULL(homeRefusal(c));
    c.freshSensors = true;
    c.moving = true;
    TEST_ASSERT_NOT_NULL(homeRefusal(c));
    c.moving = false;
    c.busy = true;
    TEST_ASSERT_NOT_NULL(homeRefusal(c));
}

void test_buttons_of_one_page_do_not_overlap() {
    const Rect* tools[] = {&kLeftButton, &kRightButton};
    const Rect* signal[] = {&kTagToggle};
    const Rect* places[] = {&kTagInside, &kTagOutside};
    const Rect* always[] = {&kTabHome, &kTabTag, &kTabTools, &kPrevious, &kNext, &kStopBar};
    const auto count = [](const auto& rects, int x, int y) {
        int hits = 0;
        for (const Rect* r : rects) hits += r->contains(x, y) ? 1 : 0;
        return hits;
    };
    for (int y = 0; y < 240; ++y) {
        for (int x = 0; x < 320; ++x) {
            const int common = count(always, x, y);
            TEST_ASSERT_TRUE(common + count(tools, x, y) <= 1);
            TEST_ASSERT_TRUE(common + count(signal, x, y) <= 1);
            TEST_ASSERT_TRUE(common + count(places, x, y) <= 1);
        }
    }
}

void test_sliding_off_cancels_a_tap() {
    Finger f;
    f.none(kReady, 500);
    f.step(kReady, 260, 20, true);
    f.step(kReady, 260, 120, false);
    TEST_ASSERT_TRUE(f.none(kReady) == Action::None);
    TEST_ASSERT_TRUE(f.ui.page() == Page::Status);
}

void test_motion_detector() {
    MotionDetector m;
    TEST_ASSERT_FALSE(m.moving(0));
    uint32_t now = 1000;
    // Jitter of one count is not motion.
    for (int i = 0; i < 100; ++i) m.onEncoders(65535, static_cast<uint16_t>(100 + i % 2), now += 15);
    TEST_ASSERT_FALSE(m.moving(now));
    // Slow drive across the counter wrap.
    uint16_t enc = 65535;
    for (int i = 0; i < 20; ++i) m.onEncoders(enc = static_cast<uint16_t>(enc + 2), 100, now += 15);
    TEST_ASSERT_TRUE(m.moving(now));
    TEST_ASSERT_LESS_THAN(200, m.stillMs(now));
    for (int i = 0; i < 100; ++i) m.onEncoders(enc, 100, now += 15);
    TEST_ASSERT_FALSE(m.moving(now));
    TEST_ASSERT_GREATER_THAN(1000, m.stillMs(now));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_stop_bar_works_on_every_page);
    RUN_TEST(test_arrows_go_round_the_pages_of_the_tab);
    RUN_TEST(test_tag_buttons_only_work_on_the_tag_page);
    RUN_TEST(test_whole_screen_stops_while_moving);
    RUN_TEST(test_finger_already_on_the_screen_stops_when_moving_starts);
    RUN_TEST(test_second_finger_also_stops);
    RUN_TEST(test_release_needs_a_full_hold);
    RUN_TEST(test_touch_that_stopped_cannot_release);
    RUN_TEST(test_sliding_off_or_second_finger_cancels_release);
    RUN_TEST(test_reset_needs_confirmation);
    RUN_TEST(test_tests_refused_when_not_ready);
    RUN_TEST(test_wifi_setup_works_without_robot_but_asks_first);
    RUN_TEST(test_set_home_asks_first);
    RUN_TEST(test_home_only_in_the_dock_and_standing_still);
    RUN_TEST(test_buttons_of_one_page_do_not_overlap);
    RUN_TEST(test_sliding_off_cancels_a_tap);
    RUN_TEST(test_motion_detector);
    return UNITY_END();
}
