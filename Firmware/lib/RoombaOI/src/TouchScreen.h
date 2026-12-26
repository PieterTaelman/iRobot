#pragma once
// Touch logic for the 320x240 screen: which page is shown and what a touch means.
// Pure logic, no I/O, so the stop rules are tested natively. Core2Ui only draws the result.
//
// Rules:
// - Robot moving, or perhaps still moving (see StopScreen): the whole screen is the stop target.
// - Robot standing still: no stop on the screen, so the pages can use all of it. The side button always stops.
// - Stopped: only a new press, held on the release button, releases the stop.
// - Two tabs hold the pages. The arrows go to the previous and next page of the open tab, and round again at the end.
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

enum class Page : uint8_t {
    // Pages with tabs, in the order of kTabs.
    Status,
    Radar,
    Sensors,
    Position,
    Actions,
    Usb,
    System,
    // Pages that fill the screen.
    ConfirmReset,
    ConfirmWifi,
    ConfirmHome,
    Moving,
    Stopped,
};

enum class Button : uint8_t {
    None,
    TabHome,
    TabTools,
    Previous,
    Next,
    Beep,
    Reset,
    Wifi,
    SetHome,
    TagToggle,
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
    Click,
    Refused,
};

constexpr Rect kTabHome{0, 0, 160, 42};
constexpr Rect kTabTools{160, 0, 160, 42};
constexpr Rect kPrevious{0, 42, 72, 42};
constexpr Rect kNext{248, 42, 72, 42};
constexpr Rect kBeep{8, 88, 148, 50};
constexpr Rect kSetHome{164, 88, 148, 50};
constexpr Rect kReset{8, 142, 148, 50};
constexpr Rect kWifi{164, 142, 148, 50};
constexpr Rect kTagToggle{240, 192, 72, 40};
constexpr Rect kCancel{8, 120, 148, 92};
constexpr Rect kConfirm{164, 120, 148, 92};
constexpr Rect kRelease{20, 116, 280, 96};

struct Tab {
    Button button;
    Rect rect;
    Page first;
    int pages;
};

constexpr Tab kTabs[] = {
    {Button::TabHome, kTabHome, Page::Status, 4},
    {Button::TabTools, kTabTools, Page::Actions, 3},
};

/// The tab that a page belongs to, or nullptr for a page that fills the screen.
constexpr const Tab* tabOf(Page page) {
    for (const Tab& tab : kTabs) {
        const int number = static_cast<int>(page) - static_cast<int>(tab.first);
        if (number >= 0 && number < tab.pages) return &tab;
    }
    return nullptr;
}

struct Status {
    bool stopped = false;
    bool moving = false;
    bool testsReady = false;
};

class TouchScreen {
public:
    static constexpr uint32_t kReleaseHoldMs = 1500;
    /// A new page ignores its buttons for a moment, so a double tap cannot hit what just appeared. A stop always works.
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
        if (p.justPressed && pressed_ == Button::None) {
            const Button button = hit(p);
            // Going to another page does no harm, so the guard would only make browsing slow.
            if (navigates(button) || nowMs - pageSinceMs_ >= kPageGuardMs) {
                pressed_ = button;
                pressedMs_ = nowMs;
            }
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
    static constexpr bool navigates(Button b) {
        return b == Button::TabHome || b == Button::TabTools || b == Button::Previous || b == Button::Next;
    }

    /// `step` is 1 for the next page of the tab and -1 for the previous one.
    static constexpr Page neighbour(Page page, int step) {
        const Tab* tab = tabOf(page);
        if (tab == nullptr) return page;
        const int first = static_cast<int>(tab->first);
        return static_cast<Page>(first + (static_cast<int>(page) - first + step + tab->pages) % tab->pages);
    }

    void choosePage(const Status& status, uint32_t nowMs) {
        const bool confirmsTest = base_ == Page::ConfirmReset;
        const bool confirmsOther = base_ == Page::ConfirmWifi || base_ == Page::ConfirmHome;
        const bool interrupted = status.stopped || status.moving;
        if ((confirmsTest && (interrupted || !status.testsReady)) || (confirmsOther && interrupted)) {
            base_ = Page::Actions;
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
        return page_ == Page::Stopped && !kRelease.contains(p.x, p.y);
    }

    Button hit(const TouchPoint& p) const {
        if (page_ == Page::Moving) return Button::None;
        if (page_ == Page::Stopped) return kRelease.contains(p.x, p.y) ? Button::Release : Button::None;
        if (page_ == Page::ConfirmReset || page_ == Page::ConfirmWifi || page_ == Page::ConfirmHome) {
            if (kCancel.contains(p.x, p.y)) return Button::Cancel;
            return kConfirm.contains(p.x, p.y) ? Button::Confirm : Button::None;
        }
        for (const Tab& tab : kTabs) {
            if (tab.rect.contains(p.x, p.y)) return tab.button;
        }
        if (kPrevious.contains(p.x, p.y)) return Button::Previous;
        if (kNext.contains(p.x, p.y)) return Button::Next;
        if (page_ == Page::Radar && kTagToggle.contains(p.x, p.y)) return Button::TagToggle;
        if (page_ == Page::Actions) {
            if (kBeep.contains(p.x, p.y)) return Button::Beep;
            if (kSetHome.contains(p.x, p.y)) return Button::SetHome;
            if (kReset.contains(p.x, p.y)) return Button::Reset;
            if (kWifi.contains(p.x, p.y)) return Button::Wifi;
        }
        return Button::None;
    }

    Action tap(Button button) {
        switch (button) {
            case Button::TabHome: base_ = Page::Status; return Action::Click;
            case Button::TabTools: base_ = Page::Actions; return Action::Click;
            case Button::Previous: base_ = neighbour(base_, -1); return Action::Click;
            case Button::Next: base_ = neighbour(base_, 1); return Action::Click;
            case Button::TagToggle: return Action::TagToggle;
            case Button::Cancel: base_ = Page::Actions; return Action::Click;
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
                base_ = Page::Actions;
                return action;
            }
            default: return Action::None;
        }
    }

    Page page_ = Page::Status;
    Page base_ = Page::Status;  // page to go back to after Moving or Stopped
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

/// Decides when the whole screen is the stop. While the robot stands still there is no other stop on the screen, so this
/// stays on the safe side: a short break in the movement does not take the stop away.
class StopScreen {
public:
    static constexpr uint32_t kStillMs = 3000;
    /// Without sensor data nobody knows if a robot that was moving has stopped.
    static constexpr uint32_t kUnknownMs = 10000;

    bool update(bool moving, bool freshSensors, uint32_t nowMs) {
        if (moving) {
            shown_ = true;
            lastMotionMs_ = nowMs;
        } else if (nowMs - lastMotionMs_ >= (freshSensors ? kStillMs : kUnknownMs)) {
            shown_ = false;
        }
        return shown_;
    }

private:
    bool shown_ = false;
    uint32_t lastMotionMs_ = 0;
};

}  // namespace touchui
