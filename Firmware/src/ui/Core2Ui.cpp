#include "Core2Ui.h"

#include <algorithm>
#include <cstdarg>
#include <cstdio>

#include "fonts/Large.h"
#include "fonts/Medium.h"
#include "fonts/Small.h"

namespace irb {

using touchui::Action;
using touchui::Button;
using touchui::Page;
using touchui::Rect;

namespace {

constexpr uint32_t kUsbPortOffMs = 4000;

// The light colors of the web app (Client-Web/src/styles.css), as RGB888.
constexpr uint32_t kBackground = 0xF3F5F8u;
constexpr uint32_t kPanel = 0xFFFFFFu;
constexpr uint32_t kSubtle = 0xEDF0F5u;
constexpr uint32_t kStrong = 0xD4DCE6u;
constexpr uint32_t kText = 0x1C2128u;
constexpr uint32_t kMuted = 0x667080u;
constexpr uint32_t kAccent = 0xF16622u;
constexpr uint32_t kAccentPressed = 0xD95314u;
constexpr uint32_t kCharcoal = 0x35393Fu;
constexpr uint32_t kCharcoalPressed = 0x667080u;
constexpr uint32_t kOk = 0x10B981u;
constexpr uint32_t kDanger = 0xE53935u;
constexpr uint32_t kDangerSoft = 0xFDECEAu;
constexpr uint32_t kWhite = 0xFFFFFFu;

constexpr Rect kScreen{0, 0, 320, 240};
constexpr Rect kTabBar{6, 4, 308, 36};
constexpr Rect kPreviousArrow{8, 46, 48, 34};
constexpr Rect kNextArrow{264, 46, 48, 34};
constexpr Rect kCard{8, 88, 304, 88};
constexpr Rect kSmallCard{8, 86, 304, 44};
constexpr Rect kBatteryCard{8, 88, 118, 68};
constexpr Rect kLinkCard{134, 88, 178, 68};
constexpr Rect kBatteryBar{18, 127, 98, 8};
constexpr Rect kReleaseBar{36, 188, 248, 10};
constexpr Rect kStopButton{6, 182, 308, 56};
constexpr int kStatusLineY = 159;

// Places on a page for the mirror. A button takes three: the shape and two lines of text.
enum Key : uint8_t {
    kKeyCard = 0,
    kKeyCard2,
    kKeyTabBar,
    kKeyTab,  // three tabs, two places each
    kKeyArrow = kKeyTab + 6,  // two arrows, two places each
    kKeyTitle = kKeyArrow + 4,
    kKeyDetail,
    kKeyPageDot,  // one for each page of the tab
    kKeyDot = kKeyPageDot + 6,
    kKeyMeterTrack = kKeyDot + 2,
    kKeyMeter,
    kKeyButton = 30,
    kKeyStop = 40,
    kKeySlot = 100,
};

std::string format(const char* pattern, ...) __attribute__((format(printf, 1, 2)));
std::string format(const char* pattern, ...) {
    char text[96];
    va_list args;
    va_start(args, pattern);
    vsnprintf(text, sizeof(text), pattern, args);
    va_end(args);
    return text;
}

const char* titleOf(Page page) {
    switch (page) {
        case Page::Status: return "Status";
        case Page::Sensors: return "Sensors";
        case Page::Position: return "Position";
        case Page::TagSignal: return "Dog tag";
        case Page::TagPlaces: return "In or out";
        case Page::Actions: return "Actions";
        case Page::Restart: return "Restart";
        case Page::Usb: return "USB";
        case Page::System: return "System";
        default: return "";
    }
}

}  // namespace

void Core2Ui::begin() {
    auto cfg = M5.config();
    // When only the Core2 restarts, the robot keeps its USB port half way a message and then never sends data again.
    // Without 5 V for a moment, it sees the same as a cable that is unplugged and plugged in, and starts fresh.
    cfg.output_power = false;
    M5.begin(cfg);
    delay(kUsbPortOffMs);
    M5.Power.setExtOutput(true);
    // Keep the rotation the library picks for this board: 320 x 240 landscape with the printed circles at the bottom.
    // On this Core2 setRotation(1) is portrait.

    loadFonts();
    canvas_.setPsram(true);
    canvas_.setColorDepth(16);
    // Without memory for the canvas, draw on the display itself: the screen must always show the stop.
    gfx_ = canvas_.createSprite(kScreen.w, kScreen.h) != nullptr ? static_cast<lgfx::LGFXBase*>(&canvas_) : &M5.Display;
    fillPage(kBackground);
    showChanges();
}

void Core2Ui::restartUsbPort() {
    portOff_ = true;
    portOffMs_ = millis();
    M5.Power.setExtOutput(false);
}

void Core2Ui::loadFonts() {
    fontData_[0].set(fontdata::kSmall, sizeof(fontdata::kSmall));
    fontData_[1].set(fontdata::kMedium, sizeof(fontdata::kMedium));
    fontData_[2].set(fontdata::kLarge, sizeof(fontdata::kLarge));
    const lgfx::IFont* const spare[] = {&fonts::Font2, &fonts::FreeSansBold9pt7b, &fonts::FreeSansBold24pt7b};
    for (size_t i = 0; i < fonts_.size(); ++i) {
        fonts_[i] = smoothFonts_[i].loadFont(&fontData_[i]) ? &smoothFonts_[i] : spare[i];
    }
}

void Core2Ui::showChanges() {
    if (gfx_ == &canvas_) {
        // In small strips and without startWrite() around it: the USB module must get its turn on the shared SPI bus.
        constexpr int kStrip = 16;
        for (const Rect& r : changes_) {
            for (int y = r.y; y < r.y + r.h; y += kStrip) {
                M5.Display.setClipRect(r.x, y, r.w, std::min(kStrip, r.y + r.h - y));
                canvas_.pushSprite(&M5.Display, 0, 0);
            }
        }
        M5.Display.clearClipRect();
    }
    changes_.clear();
}

void Core2Ui::fillPage(uint32_t color) {
    gfx_->fillScreen(color);
    mirror_.clear(color);
    changes_.push_back(kScreen);
}

void Core2Ui::fill(uint8_t key, const Rect& r, uint32_t color, int radius, uint32_t behind) {
    mirror_.set(key, {ScreenMirror::Kind::Fill, r.x, r.y, r.w, r.h, radius, color, ""});
    if (r.w <= 0) return;
    // The smooth corners mix with what is behind them, so first remove the corners of the previous color.
    gfx_->fillRect(r.x, r.y, r.w, r.h, behind);
    gfx_->fillSmoothRoundRect(r.x, r.y, r.w, r.h, radius, color);
    changes_.push_back(r);
}

void Core2Ui::centered(uint8_t key, const char* text, int x, int y, int size, uint32_t color, uint32_t background) {
    gfx_->setFont(fonts_[size]);
    gfx_->setTextDatum(middle_center);
    gfx_->setTextPadding(0);
    gfx_->setTextColor(color, background);
    gfx_->drawString(text, x, y);
    const int width = gfx_->textWidth(text);
    const int height = gfx_->fontHeight();
    mirror_.set(key, {ScreenMirror::Kind::TextCenter, x, y, width, size, 0, color, text});
    changes_.push_back({x - width / 2 - 1, y - height / 2 - 1, width + 2, height + 2});
}

/// One or two lines of text on a filled button.
void Core2Ui::drawButton(uint8_t key, const Rect& r, const char* line1, const char* line2, uint32_t color,
                         uint32_t textColor) {
    fill(key, r, color, 14, kBackground);
    const int cx = r.x + r.w / 2;
    const int cy = r.y + r.h / 2;
    centered(key + 1, line1, cx, line2 ? cy - 11 : cy, 1, textColor, color);
    if (line2) centered(key + 2, line2, cx, cy + 11, 1, textColor, color);
}

void Core2Ui::drawMeter(uint8_t key, const Rect& track, int percent, uint32_t color, uint32_t trackColor,
                        uint32_t behind) {
    const int radius = track.h / 2;
    // A round end needs at least the height of the bar.
    const int width = percent <= 0 ? 0 : std::max(track.h, track.w * percent / 100);
    const Rect level{track.x, track.y, width, track.h};
    if (!mirror_.set(key, {ScreenMirror::Kind::Fill, level.x, level.y, level.w, level.h, radius, color, ""})) return;
    fill(kKeyMeterTrack, track, trackColor, radius, behind);
    fill(key, level, color, radius, trackColor);
}

void Core2Ui::drawDot(uint8_t key, int x, int y, uint32_t color) {
    const Rect r{x, y, 8, 8};
    if (mirror_.set(key, {ScreenMirror::Kind::Fill, r.x, r.y, r.w, r.h, 4, color, ""})) fill(key, r, color, 4, kPanel);
}

void Core2Ui::drawText(size_t slot, int x, int y, int width, int size, uint32_t color, uint32_t background,
                       const std::string& text) {
    Slot& s = slots_[slot];
    if (s.text == text && s.color == color) {
        return;
    }
    s.text = text;
    s.color = color;

    gfx_->setFont(fonts_[size]);
    std::string fitted = text;
    while (!fitted.empty() && gfx_->textWidth(fitted.c_str()) > width) {
        fitted.pop_back();
    }
    const int height = gfx_->fontHeight();
    gfx_->fillRect(x, y, width, height, background);
    gfx_->setTextDatum(top_left);
    gfx_->setTextPadding(0);
    gfx_->setTextColor(color, background);
    gfx_->drawString(fitted.c_str(), x, y);
    mirror_.set(static_cast<uint8_t>(kKeySlot + slot),
                {ScreenMirror::Kind::TextLeft, x, y, static_cast<int>(gfx_->textWidth(fitted.c_str())), size, 0, color,
                 fitted});
    changes_.push_back({x, y, width, height});
}

void Core2Ui::drawRow(size_t row, int y, const char* name, const std::string& value, uint32_t color) {
    drawText(row * 2, 20, y, 100, 0, kMuted, kPanel, name);
    drawText(row * 2 + 1, 124, y, 180, 0, color, kPanel, value);
}

Action Core2Ui::poll(const touchui::Status& status) {
    M5.update();

    touchui::TouchPoint points[5];
    size_t count = 0;
    for (size_t i = 0; i < M5.Touch.getCount() && count < 5; ++i) {
        const auto touch = M5.Touch.getDetail(i);
        if (touch.isPressed()) {
            points[count++] = {touch.x, touch.y, touch.wasPressed()};
        }
    }
    const Action action = touch_.update(points, count, status, millis());

    // The PMIC reports a power button click on release, so touch is the fastest way to stop.
    if (M5.BtnPWR.wasClicked() || M5.BtnPWR.wasHold()) {
        return Action::Stop;
    }
    return action;
}

void Core2Ui::drawTabs() {
    static const char* const kNames[] = {"Home", "Tag", "Tools"};
    const touchui::Tab* open = touchui::tabOf(touch_.page());
    fill(kKeyTabBar, kTabBar, kPanel, 12, kBackground);
    uint8_t key = kKeyTab;
    for (size_t i = 0; i < 3; ++i) {
        const touchui::Tab& tab = touchui::kTabs[i];
        const bool selected = &tab == open;
        const uint32_t color = selected ? kAccent : touch_.pressed() == tab.button ? kStrong : kPanel;
        const Rect pill{kTabBar.x + 3 + static_cast<int>(i) * 101, kTabBar.y + 3, 100, kTabBar.h - 6};
        fill(key, pill, color, 10, kPanel);
        centered(key + 1, kNames[i], pill.x + pill.w / 2, pill.y + pill.h / 2, 1, selected ? kWhite : kMuted, color);
        key += 2;
    }
}

void Core2Ui::drawArrows() {
    const auto arrow = [this](uint8_t key, const Rect& r, const char* sign, Button button) {
        const uint32_t color = touch_.pressed() == button ? kStrong : kPanel;
        fill(key, r, color, 12, kBackground);
        centered(key + 1, sign, r.x + r.w / 2, r.y + r.h / 2 - 3, 2, kText, color);
    };
    arrow(kKeyArrow, kPreviousArrow, "\u2039", Button::Previous);
    arrow(kKeyArrow + 2, kNextArrow, "\u203A", Button::Next);
}

/// The name of the page between the arrows, with a dot for every page of the tab.
void Core2Ui::drawPageHeader() {
    const Page page = touch_.page();
    const touchui::Tab* tab = touchui::tabOf(page);
    drawArrows();
    centered(kKeyTitle, titleOf(page), 160, 58, 1, kText, kBackground);
    int x = 160 - (tab->pages * 12 + 6) / 2;
    for (int i = 0; i < tab->pages; ++i) {
        const bool here = static_cast<int>(tab->first) + i == static_cast<int>(page);
        const int width = here ? 16 : 6;
        fill(static_cast<uint8_t>(kKeyPageDot + i), {x, 74, width, 6}, here ? kAccent : kStrong, 3, kBackground);
        x += width + 6;
    }
}

void Core2Ui::drawButtons(const tag::View& tag) {
    const Button pressed = touch_.pressed();
    const auto button = [&](uint8_t index, const Rect& r, Button b, const char* line1, const char* line2,
                            bool enabled = true, bool highlighted = false) {
        const uint32_t normal = !enabled ? kSubtle : highlighted ? kAccent : kCharcoal;
        const uint32_t held = !enabled ? kSubtle : highlighted ? kAccentPressed : kCharcoalPressed;
        drawButton(static_cast<uint8_t>(kKeyButton + index * 3), r, line1, line2, pressed == b ? held : normal,
                   enabled ? kWhite : kMuted);
    };
    switch (touch_.page()) {
        case Page::Actions:
            button(0, touchui::kLeftButton, Button::Beep, "Beep", nullptr, touch_.testsReady());
            button(1, touchui::kRightButton, Button::SetHome, "Set home", nullptr);
            break;
        case Page::Restart:
            button(0, touchui::kLeftButton, Button::Reset, "Reset", "robot", touch_.testsReady());
            button(1, touchui::kRightButton, Button::Wifi, "Wi-Fi", "setup");
            break;
        case Page::TagSignal:
            button(0, touchui::kTagToggle, Button::TagToggle, tag.running ? "Stop scanning" : "Start scanning", nullptr,
                   true, !tag.running);
            break;
        case Page::TagPlaces:
            button(0, touchui::kTagInside, Button::TagInside, "Inside", nullptr, true, tag.place == tag::Place::Inside);
            button(1, touchui::kTagOutside, Button::TagOutside, "Outside", nullptr, true,
                   tag.place == tag::Place::Outside);
            break;
        case Page::ConfirmReset:
        case Page::ConfirmWifi:
        case Page::ConfirmHome: {
            const char* label = touch_.page() == Page::ConfirmReset  ? "Reset"
                                : touch_.page() == Page::ConfirmHome ? "Set home"
                                                                     : "Restart";
            button(0, touchui::kCancel, Button::Cancel, "Cancel", nullptr);
            button(1, touchui::kConfirm, Button::Confirm, label, nullptr, true, true);
            break;
        }
        default: break;
    }
}

void Core2Ui::drawFrame(const UiSnapshot& snap) {
    const Page page = touch_.page();
    slots_.fill({});

    if (page == Page::Moving) {
        fillPage(kDanger);
        centered(kKeyTitle, "STOP", 160, 112, 2, kWhite, kDanger);
        centered(kKeyDetail, "Touch anywhere", 160, 160, 1, kWhite, kDanger);
        return;
    }
    if (page == Page::Stopped) {
        fillPage(kDangerSoft);
        centered(kKeyTitle, "STOPPED", 160, 44, 2, kDanger, kDangerSoft);
        fill(kKeyButton, touchui::kRelease, kCharcoal, 16, kDangerSoft);
        centered(kKeyButton + 1, "Hold to release", 160, 156, 1, kWhite, kCharcoal);
        fill(kKeyMeterTrack, kReleaseBar, kMuted, kReleaseBar.h / 2, kCharcoal);
        return;
    }

    fillPage(kBackground);
    if (touchui::tabOf(page) != nullptr) {
        drawTabs();
        drawPageHeader();
        switch (page) {
            case Page::Status:
                fill(kKeyCard, kBatteryCard, kPanel, 14, kBackground);
                fill(kKeyCard2, kLinkCard, kPanel, 14, kBackground);
                fill(kKeyMeterTrack, kBatteryBar, kSubtle, kBatteryBar.h / 2, kPanel);
                break;
            case Page::TagSignal:
            case Page::TagPlaces: fill(kKeyCard, kSmallCard, kPanel, 14, kBackground); break;
            case Page::Actions:
            case Page::Restart: break;
            default: fill(kKeyCard, kCard, kPanel, 14, kBackground); break;
        }
    } else {
        const char* title = "Restart the robot?";
        const char* detail = "The connection drops for a moment.";
        if (page == Page::ConfirmWifi) {
            title = snap.wifiSetup ? "Leave Wi-Fi setup?" : "Open Wi-Fi setup?";
            detail = snap.wifiSetup ? "Restarts and tries the saved Wi-Fi." : "Restarts. Saved settings are kept.";
        } else if (page == Page::ConfirmHome) {
            title = "Set home here?";
            detail = "The robot must stand in its dock.";
        }
        centered(kKeyTitle, title, 160, 36, 1, kText, kBackground);
        centered(kKeyDetail, detail, 160, 68, 0, kMuted, kBackground);
    }
    drawButtons(snap.dogTag);
    fill(kKeyStop, kStopButton, kDanger, 16, kBackground);
    centered(kKeyStop + 1, "STOP", 160, kStopButton.y + kStopButton.h / 2, 2, kWhite, kDanger);
}

void Core2Ui::drawStatus(const UiSnapshot& snap) {
    const bool known = snap.haveSensors && snap.sensors.capacity > 0;
    const int battery = known ? std::min(100, static_cast<int>(snap.sensors.charge * 100u / snap.sensors.capacity)) : 0;

    drawText(0, 18, 94, 98, 2, kText, kPanel, known ? format("%d%%", battery) : "--%");
    drawMeter(kKeyMeter, kBatteryBar, battery, battery <= 20 ? kDanger : kOk, kSubtle, kPanel);
    drawText(1, 18, 137, 98, 0, kMuted, kPanel, snap.haveSensors ? chargingStateName(snap.sensors.chargingState) : "Battery");

    const char* robot = "Not connected";
    bool robotOk = false;
    if (!snap.usbReady) {
        robot = "No USB module";
    } else if (snap.cdcMounted && snap.haveSensors) {
        robot = "Connected";
        robotOk = true;
    } else if (snap.cdcMounted) {
        robot = "Asleep?";
    } else if (snap.usbAttached) {
        robot = "Unknown device";
    }
    drawText(2, 144, 93, 42, 0, kMuted, kPanel, "Robot");
    drawDot(kKeyDot, 190, 97, robotOk ? kOk : kAccent);
    drawText(3, 203, 93, 106, 0, kText, kPanel, robot);
    drawText(4, 144, 113, 42, 0, kMuted, kPanel, "Wi-Fi");
    drawDot(kKeyDot + 1, 190, 117, snap.wifiConnected ? kOk : kAccent);
    drawText(5, 203, 113, 106, 0, kText, kPanel,
             snap.wifiConnected ? snap.ipAddress : snap.wifiSetup ? "Not set up" : "Connecting...");
    drawText(6, 144, 133, 42, 0, kMuted, kPanel, "Used");
    drawText(7, 203, 133, 106, 0, kText, kPanel, snap.controlledBy == "-" ? "By nobody" : "By " + snap.controlledBy);

    drawText(8, 8, kStatusLineY, 304, 0, snap.wifiSetup ? kAccentPressed : kMuted, kBackground,
             snap.wifiSetup ? "Setup: join IRobot-setup, open " + snap.ipAddress : snap.lastStatus);
}

/// The robot's USB port only wakes up when the module gives it 5 V, which comes from the Core2.
void Core2Ui::checkPower(uint32_t now) {
    if (portOff_) {
        if (now - portOffMs_ < kUsbPortOffMs) return;
        portOff_ = false;
        M5.Power.setExtOutput(true);
    }
    if (!power_.empty() && now - lastPowerMs_ < 2000) return;
    lastPowerMs_ = now;
    // M5Unified turns the output on at the start, but skips that when the battery seems empty.
    const bool on = M5.Power.getExtOutput() || M5.Power.setExtOutput(true);
    const std::string power = format("%.2f V, 5 V output %s", M5.Power.getBatteryVoltage() / 1000.0f, on ? "on" : "OFF");
    if (power_.empty() || !on) Serial.printf("[power] %s\r\n", power.c_str());
    power_ = power;
}

void Core2Ui::drawSensors(const UiSnapshot& snap) {
    const SensorData& s = snap.sensors;
    const auto row = [&](size_t i, const char* name, bool on, const char* text) {
        drawRow(i, 94 + static_cast<int>(i) * 20, name, !snap.haveSensors ? "No data yet" : on ? text : "No",
                snap.haveSensors && on ? kAccentPressed : kText);
    };
    row(0, "Bumper", (s.bumpsWheeldrops & 0x03) != 0, "Pressed");
    row(1, "Wheel drop", (s.bumpsWheeldrops & 0x0C) != 0, "Yes");
    row(2, "Cliff", s.cliffLeft || s.cliffFrontLeft || s.cliffFrontRight || s.cliffRight, "Yes");
    drawRow(3, 154, "Mode",
            snap.haveSensors ? format("%s, %.2f V, %d mA", oiModeName(s.oiMode), s.voltage / 1000.0f, s.current)
                             : std::string("No data yet"),
            kText);
}

void Core2Ui::drawPosition(const UiSnapshot& snap) {
    drawRow(0, 94, "X", format("%.0f mm", snap.pose.x), kText);
    drawRow(1, 114, "Y", format("%.0f mm", snap.pose.y), kText);
    drawRow(2, 134, "Driven", format("%.0f mm", snap.travelledMm), kText);
    drawRow(3, 154, "Encoders",
            snap.haveSensors ? format("L %u   R %u", snap.sensors.leftEncoder, snap.sensors.rightEncoder)
                             : std::string("No data yet"),
            kText);
}

void Core2Ui::drawUsb(const UiSnapshot& snap) {
    drawRow(0, 94, "Robot",
            !snap.usbReady        ? std::string("Module not found")
            : snap.usbAttached    ? format("%04X:%04X %s", snap.vid, snap.pid, snap.cdcMounted ? "OK" : "no serial")
            : snap.usbDeviceSeen  ? std::string("Found, no answer yet")
                                  : std::string("Nothing on the cable"),
            snap.cdcMounted ? kText : kAccentPressed);
    drawRow(1, 114, "Sensor data", snap.haveSensors ? format("%.1f per second", snap.fps) : std::string("No data yet"),
            kText);
    drawRow(2, 134, "Errors", format("%lu", static_cast<unsigned long>(snap.checksumErrors)), kText);
    drawRow(3, 154, "Power", power_, kText);
}

void Core2Ui::drawSystem(const UiSnapshot& snap) {
    drawRow(0, 94, "Version", snap.firmwareVersion, kText);
    drawRow(1, 114, "Address", snap.ipAddress.empty() ? "No Wi-Fi" : snap.ipAddress, kText);
    drawRow(2, 134, "Free memory", format("%lu KB", static_cast<unsigned long>(snap.freeHeapBytes / 1024u)), kText);
    drawRow(3, 154, "Lowest", format("%lu KB", static_cast<unsigned long>(snap.minFreeHeapBytes / 1024u)), kText);
}

/// Measures only: nothing on this page decides whether the robot may drive.
void Core2Ui::drawTagSignal(const tag::View& tag) {
    const uint32_t now = millis();
    const uint32_t quietS = (now - tag.signalMs) / 1000;
    std::string title = "Not scanning";
    std::string detail = "Start it to look for the tag";
    uint32_t color = kText;
    if (tag.problem) {
        title = "Bluetooth not started";
        detail = tag.problem;
        color = kAccentPressed;
    } else if (tag.running && tag.paused) {
        title = "Paused";
        detail = "Goes on when the robot stands still";
        color = kAccentPressed;
    } else if (tag.running && !tag.haveSignal) {
        title = "Looking for the tag...";
        detail = format("Tags nearby: %lu   No answer: %lu", static_cast<unsigned long>(tag.known),
                        static_cast<unsigned long>(tag.failedChecks));
    } else if (tag.running) {
        const bool quiet = quietS >= 15;
        title = quiet ? "No signal" : format("%d dBm", tag.rssi);
        detail = format("%lu s ago, found %lux, address %lu min old", static_cast<unsigned long>(quietS),
                        static_cast<unsigned long>(tag.recognised),
                        static_cast<unsigned long>((now - tag.newAddressMs) / 60000));
        if (quiet) color = kAccentPressed;
    }
    drawText(0, 20, 88, 280, 1, color, kPanel, title);
    drawText(1, 20, 110, 280, 0, kMuted, kPanel, detail);
}

void Core2Ui::drawTagPlaces(const tag::View& tag) {
    const auto range = [](const tag::PlaceView& p) {
        if (p.count == 0) return std::string("No data yet");
        return format("%d, %d to %d (%lu)", p.middle, p.low, p.high, static_cast<unsigned long>(p.count));
    };
    drawRow(0, 90, "Inside", range(tag.inside), kText);
    drawRow(1, 110, "Outside", range(tag.outside), kText);
}

void Core2Ui::render(const UiSnapshot& snap) {
    const uint32_t now = millis();
    if (!snap.haveSensors || touch_.page() == Page::Usb) checkPower(now);
    const Page page = touch_.page();
    const Button pressed = touch_.pressed();
    const bool newPage = !drawnOnce_ || page != drawnPage_;
    // Page changes and button presses show at once; values refresh about 7 times per second.
    if (!newPage && pressed == drawnPressed_ && now - lastDrawMs_ < 150) {
        return;
    }
    lastDrawMs_ = now;

    if (newPage) {
        drawFrame(snap);
    } else if (pressed != drawnPressed_ || touch_.testsReady() != drawnReady_ || snap.dogTag.running != drawnTagRunning_ ||
               snap.dogTag.place != drawnTagPlace_) {
        if (touchui::tabOf(page) != nullptr) {
            drawTabs();
            drawArrows();
        }
        drawButtons(snap.dogTag);
    }
    drawnOnce_ = true;
    drawnPage_ = page;
    drawnPressed_ = pressed;
    drawnReady_ = touch_.testsReady();
    drawnTagRunning_ = snap.dogTag.running;
    drawnTagPlace_ = snap.dogTag.place;

    drawPage(snap, now);
    showChanges();
}

/// The values on the page, which change while it is open.
void Core2Ui::drawPage(const UiSnapshot& snap, uint32_t now) {
    switch (touch_.page()) {
        case Page::Status: drawStatus(snap); break;
        case Page::Sensors: drawSensors(snap); break;
        case Page::Position: drawPosition(snap); break;
        case Page::TagSignal: drawTagSignal(snap.dogTag); break;
        case Page::TagPlaces: drawTagPlaces(snap.dogTag); break;
        case Page::Usb: drawUsb(snap); break;
        case Page::System: drawSystem(snap); break;
        case Page::Actions:
        case Page::Restart: drawText(0, 8, kStatusLineY, 304, 0, kMuted, kBackground, snap.lastStatus); break;
        case Page::Moving: drawText(0, 12, 12, 296, 1, kWhite, kDanger, snap.activity); break;
        case Page::Stopped:
            drawText(0, 20, 84, 280, 0, kText, kDangerSoft, snap.lastStatus);
            drawMeter(kKeyMeter, kReleaseBar, touch_.releasePercent(now), kAccent, kMuted, kCharcoal);
            break;
        default: break;
    }
}

void Core2Ui::beepOk() {
    M5.Speaker.tone(1800, 70);
}

void Core2Ui::beepError() {
    M5.Speaker.tone(600, 180);
}

void Core2Ui::beepClick() {
    M5.Speaker.tone(2400, 15);
}

}  // namespace irb
