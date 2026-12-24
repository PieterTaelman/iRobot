#pragma once
// Touch logic for the 320x240 screen: which page is shown and what a touch means.
// Pure logic, no I/O, so the stop rules are tested natively. Core2Ui only draws the result.
//
// Rules:
// - Robot moving: the whole screen is the stop target.
// - Robot standing still: the red STOP bar is on every page and works on touch-down.
// - Stopped: only a new press, held on the release button, releases the stop.
// - Normal buttons work when the finger is lifted inside the button. Sliding off cancels.

#include <cstddef>
#include <cstdint>
#include <cstdlib>

namespace touchui {

struct Rect {
    int x, y, w, h;
    constexpr bool contains(int px, int py) const { return px >= x && px < x + w && py >= y && py < y + h; }
};

struct TouchPoint {
    int x = 0;
    int y = 0;
    bool justPressed = false;
};

enum class Page : uint8_t { Home, Details, Tag, Tests, ConfirmReset, ConfirmWifi, ConfirmHome, Moving, Stopped };

enum class Button : uint8_t {
    None,
    TabHome,
    TabDetails,
    TabTag,
    TabTests,
    Beep,
    Reset,
    Wifi,
    SetHome,
    TagToggle,
    TagInside,
    TagOutside,
    Cancel,
    Confirm,
    Release,
};

enum class Action : uint8_t {
    None,
    Stop,
    ReleaseStop,
    BeepTest,
    SendReset,
    WifiSetup,
    SetHome,
    TagToggle,
    TagInside,
    TagOutside,
    Click,
    Refused,
};

constexpr Rect kTabHome{0, 0, 84, 44};
constexpr Rect kTabDetails{85, 0, 94, 44};
constexpr Rect kTabTag{180, 0, 62, 44};
constexpr Rect kTabTests{243, 0, 77, 44};
constexpr Rect kBeep{8, 52, 70, 92};
constexpr Rect kSetHome{86, 52, 70, 92};
constexpr Rect kReset{164, 52, 70, 92};
constexpr Rect kWifi{242, 52, 70, 92};
constexpr Rect kTagToggle{8, 126, 92, 48};
constexpr Rect kTagInside{108, 126, 98, 48};
constexpr Rect kTagOutside{214, 126, 98, 48};
constexpr Rect kCancel{8, 104, 148, 68};
constexpr Rect kConfirm{164, 104, 148, 68};
constexpr Rect kRelease{20, 116, 280, 96};
// Taller than the screen on purpose: the touch panel goes on below it, over the three printed circles.
constexpr Rect kStopBar{0, 180, 320, 200};

struct Status {
    bool stopped = false;
    bool moving = false;
    bool testsReady = false;
};

class TouchScreen {
public:
    static constexpr uint32_t kReleaseHoldMs = 1500;
    /// A new page ignores its buttons for a moment, so a double tap cannot hit what just appeared. STOP always works.
    static constexpr uint32_t kPageGuardMs = 400;

    Page page() const { return page_; }
    Button pressed() const { return pressed_; }
    bool testsReady() const { return testsReady_; }

    /// 0..100 while the release button is held.
    int releasePercent(uint32_t nowMs) const {
        if (pressed_ != Button::Release) return 0;
        const uint32_t held = nowMs - pressedMs_;
        return held >= kReleaseHoldMs ? 100 : static_cast<int>(held * 100 / kReleaseHoldMs);
    }

    /// Call every loop with all fingers that are on the panel now.
    Action update(const TouchPoint* points, size_t count, const Status& status, uint32_t nowMs) {
        testsReady_ = status.testsReady;
        choosePage(status, nowMs);

        for (size_t i = 0; i < count; ++i) {
            // While the robot moves, a finger that was already on the screen counts too.
            if ((points[i].justPressed || page_ == Page::Moving) && isStopTouch(points[i])) {
                pressed_ = Button::None;
                return Action::Stop;
            }
        }

        if (count == 0) {
            const Button tapped = pressed_;
            pressed_ = Button::None;
            // The release button works by holding, never by lifting the finger.
            return tapped == Button::None || tapped == Button::Release ? Action::None : tap(tapped);
        }
        if (count > 1) {
            pressed_ = Button::None;
            return Action::None;
        }

        const TouchPoint& p = points[0];
        if (p.justPressed && pressed_ == Button::None && nowMs - pageSinceMs_ >= kPageGuardMs) {
            pressed_ = hit(p);
            pressedMs_ = nowMs;
        } else if (pressed_ != Button::None && hit(p) != pressed_) {
            pressed_ = Button::None;
        }

        if (pressed_ == Button::Release && nowMs - pressedMs_ >= kReleaseHoldMs) {
            pressed_ = Button::None;
            return Action::ReleaseStop;
        }
        return Action::None;
    }

private:
    void choosePage(const Status& status, uint32_t nowMs) {
        const bool confirmsTest = base_ == Page::ConfirmReset;
        const bool confirmsOther = base_ == Page::ConfirmWifi || base_ == Page::ConfirmHome;
        const bool interrupted = status.stopped || status.moving;
        if ((confirmsTest && (interrupted || !status.testsReady)) || (confirmsOther && interrupted)) {
            base_ = Page::Tests;
        }
        const Page next = status.stopped ? Page::Stopped : status.moving ? Page::Moving : base_;
        if (next != page_) {
            page_ = next;
            pageSinceMs_ = nowMs;
            pressed_ = Button::None;
        }
    }

    bool isStopTouch(const TouchPoint& p) const {
        if (page_ == Page::Moving) return true;
        // Already stopped: a touch next to the release button sends the stop once more, which is harmless.
        if (page_ == Page::Stopped) return !kRelease.contains(p.x, p.y);
        return kStopBar.contains(p.x, p.y);
    }

    Button hit(const TouchPoint& p) const {
        if (page_ == Page::Moving) return Button::None;
        if (page_ == Page::Stopped) return kRelease.contains(p.x, p.y) ? Button::Release : Button::None;
        if (page_ == Page::ConfirmReset || page_ == Page::ConfirmWifi || page_ == Page::ConfirmHome) {
            if (kCancel.contains(p.x, p.y)) return Button::Cancel;
            return kConfirm.contains(p.x, p.y) ? Button::Confirm : Button::None;
        }
        if (kTabHome.contains(p.x, p.y)) return Button::TabHome;
        if (kTabDetails.contains(p.x, p.y)) return Button::TabDetails;
        if (kTabTag.contains(p.x, p.y)) return Button::TabTag;
        if (kTabTests.contains(p.x, p.y)) return Button::TabTests;
        if (page_ == Page::Tag) {
            if (kTagToggle.contains(p.x, p.y)) return Button::TagToggle;
            if (kTagInside.contains(p.x, p.y)) return Button::TagInside;
            if (kTagOutside.contains(p.x, p.y)) return Button::TagOutside;
        }
        if (page_ == Page::Tests) {
            if (kBeep.contains(p.x, p.y)) return Button::Beep;
            if (kReset.contains(p.x, p.y)) return Button::Reset;
            if (kWifi.contains(p.x, p.y)) return Button::Wifi;
            if (kSetHome.contains(p.x, p.y)) return Button::SetHome;
        }
        return Button::None;
    }

    Action tap(Button button) {
        switch (button) {
            case Button::TabHome: base_ = Page::Home; return Action::Click;
            case Button::TabDetails: base_ = Page::Details; return Action::Click;
            case Button::TabTag: base_ = Page::Tag; return Action::Click;
            case Button::TagToggle: return Action::TagToggle;
            case Button::TagInside: return Action::TagInside;
            case Button::TagOutside: return Action::TagOutside;
            case Button::TabTests:
            case Button::Cancel: base_ = Page::Tests; return Action::Click;
            case Button::Beep: return testsReady_ ? Action::BeepTest : Action::Refused;
            case Button::Reset:
                if (!testsReady_) return Action::Refused;
                base_ = Page::ConfirmReset;
                return Action::Click;
            case Button::Wifi:
                // Also needed without a robot, so this one does not depend on testsReady.
                base_ = Page::ConfirmWifi;
                return Action::Click;
            case Button::SetHome:
                // Always opens: when home cannot be set, the status line tells why.
                base_ = Page::ConfirmHome;
                return Action::Click;
            case Button::Confirm: {
                const Action action = base_ == Page::ConfirmWifi   ? Action::WifiSetup
                                      : base_ == Page::ConfirmHome ? Action::SetHome
                                                                   : Action::SendReset;
                base_ = Page::Tests;
                return action;
            }
            default: return Action::None;
        }
    }

    Page page_ = Page::Home;
    Page base_ = Page::Home;  // page to go back to after Moving or Stopped
    Button pressed_ = Button::None;
    uint32_t pressedMs_ = 0;
    uint32_t pageSinceMs_ = 0;
    bool testsReady_ = false;
};

/// Sees from the wheel encoders that the robot moves, also when it drives by itself (for example Seek Dock).
class MotionDetector {
public:
    static constexpr uint32_t kWindowMs = 200;
    static constexpr int kMinCounts = 10;       // about 4.5 mm; encoder jitter stays below this
    static constexpr uint32_t kHoldMs = 1000;   // keeps the stop page up between short joystick moves

    void reset() { haveReference_ = false; }

    void onEncoders(uint16_t left, uint16_t right, uint32_t nowMs) {
        if (!haveReference_) {
            setReference(left, right, nowMs);
            return;
        }
        // The counters wrap at 65535; the 16-bit difference stays correct.
        const int dl = std::abs(static_cast<int>(static_cast<int16_t>(left - left_)));
        const int dr = std::abs(static_cast<int>(static_cast<int16_t>(right - right_)));
        if (dl >= kMinCounts || dr >= kMinCounts) {
            markMoving(nowMs);
            setReference(left, right, nowMs);
        } else if (nowMs - referenceMs_ >= kWindowMs) {
            setReference(left, right, nowMs);
        }
    }

    void markMoving(uint32_t nowMs) {
        seen_ = true;
        lastMotionMs_ = nowMs;
    }

    bool moving(uint32_t nowMs) const { return seen_ && nowMs - lastMotionMs_ < kHoldMs; }

    /// How long ago the last motion was.
    uint32_t stillMs(uint32_t nowMs) const { return seen_ ? nowMs - lastMotionMs_ : UINT32_MAX; }

private:
    void setReference(uint16_t left, uint16_t right, uint32_t nowMs) {
        haveReference_ = true;
        left_ = left;
        right_ = right;
        referenceMs_ = nowMs;
    }

    bool haveReference_ = false;
    bool seen_ = false;
    uint16_t left_ = 0;
    uint16_t right_ = 0;
    uint32_t referenceMs_ = 0;
    uint32_t lastMotionMs_ = 0;
};

}  // namespace touchui
