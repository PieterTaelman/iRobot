#include "Core2Ui.h"

#include <M5Unified.h>
#include <algorithm>
#include <cstdarg>
#include <cstdio>

namespace irb {

using touchui::Action;
using touchui::Button;
using touchui::Page;
using touchui::Rect;

namespace {

constexpr uint32_t kUsbPortOffMs = 4000;

// RGB888 colors.
constexpr uint32_t kBlack = 0x000000u;
constexpr uint32_t kWhite = 0xFFFFFFu;
constexpr uint32_t kGrey = 0xA8B0B8u;
constexpr uint32_t kPanel = 0x26323Cu;
constexpr uint32_t kDisabledText = 0x6C7880u;
constexpr uint32_t kBlue = 0x1565C0u;
constexpr uint32_t kPressed = 0x4FA3F7u;
constexpr uint32_t kGreen = 0x43D17Au;
constexpr uint32_t kAmber = 0xFFB300u;
constexpr uint32_t kRed = 0xD01818u;
constexpr uint32_t kDarkRed = 0x5A0C0Cu;

constexpr Rect kBatteryBar{12, 102, 112, 16};

// Places on a page for the mirror. A button takes three: the shape and two lines of text.
enum Key : uint8_t {
    kKeyTab = 0,  // four tabs, two places each
    kKeyButton = 10,
    kKeyStop = 30,
    kKeyTitle = 40,
    kKeyDetail,
    kKeyBatteryOutline,
    kKeyBatteryFill,
    kKeyRelease,
    kKeyReleaseOutline,
    kKeyReleaseProgress,
    kKeyReleaseLabel,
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

void setFont(int size) {
    if (size == 2) {
        M5.Display.setFont(&fonts::FreeSansBold24pt7b);
    } else if (size == 1) {
        M5.Display.setFont(&fonts::FreeSansBold12pt7b);
    } else {
        M5.Display.setFont(&fonts::Font2);
    }
}

bool isTab(Page page) { return page == Page::Home || page == Page::Details || page == Page::Tag || page == Page::Tests; }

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
    fillPage(kBlack);
}

void Core2Ui::restartUsbPort() {
    portOff_ = true;
    portOffMs_ = millis();
    M5.Power.setExtOutput(false);
}

void Core2Ui::fillPage(uint32_t color) {
    M5.Display.fillScreen(color);
    mirror_.clear(color);
}

void Core2Ui::fill(uint8_t key, const Rect& r, uint32_t color, int radius) {
    if (radius > 0) {
        M5.Display.fillRoundRect(r.x, r.y, r.w, r.h, radius, color);
    } else if (r.w > 0) {
        M5.Display.fillRect(r.x, r.y, r.w, r.h, color);
    }
    mirror_.set(key, {ScreenMirror::Kind::Fill, r.x, r.y, r.w, r.h, radius, color, ""});
}

void Core2Ui::outline(uint8_t key, const Rect& r, uint32_t color) {
    M5.Display.drawRect(r.x, r.y, r.w, r.h, color);
    mirror_.set(key, {ScreenMirror::Kind::Outline, r.x, r.y, r.w, r.h, 0, color, ""});
}

void Core2Ui::centered(uint8_t key, const char* text, int x, int y, int size, uint32_t color, uint32_t background) {
    setFont(size);
    M5.Display.setTextDatum(middle_center);
    M5.Display.setTextPadding(0);
    M5.Display.setTextColor(color, background);
    M5.Display.drawString(text, x, y);
    mirror_.set(key, {ScreenMirror::Kind::TextCenter, x, y, static_cast<int>(M5.Display.textWidth(text)), size, 0,
                      color, text});
}

/// One or two lines of text on a filled button.
void Core2Ui::drawButton(uint8_t key, const Rect& r, const char* line1, const char* line2, uint32_t color,
                         uint32_t textColor) {
    fill(key, r, color, 8);
    const int cx = r.x + r.w / 2;
    const int cy = r.y + r.h / 2;
    centered(key + 1, line1, cx, line2 ? cy - 14 : cy, 1, textColor, color);
    if (line2) centered(key + 2, line2, cx, cy + 14, 1, textColor, color);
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

void Core2Ui::drawText(size_t slot, int x, int y, int width, int size, uint32_t color, uint32_t background,
                       const std::string& text) {
    Slot& s = slots_[slot];
    if (s.text == text && s.color == color) {
        return;
    }
    s.text = text;
    s.color = color;

    setFont(size);
    std::string fitted = text;
    while (!fitted.empty() && M5.Display.textWidth(fitted.c_str()) > width) {
        fitted.pop_back();
    }
    // The padding clears what is left of a longer previous text, so no full-screen wipe is needed.
    M5.Display.setTextDatum(top_left);
    M5.Display.setTextColor(color, background);
    M5.Display.setTextPadding(width);
    M5.Display.drawString(fitted.c_str(), x, y);
    mirror_.set(static_cast<uint8_t>(kKeySlot + slot),
                {ScreenMirror::Kind::TextLeft, x, y, static_cast<int>(M5.Display.textWidth(fitted.c_str())), size, 0,
                 color, fitted});
}

void Core2Ui::drawTabs() {
    const struct {
        const Rect& rect;
        const char* name;
        Page page;
        Button button;
    } tabs[] = {
        {touchui::kTabHome, "Home", Page::Home, Button::TabHome},
        {touchui::kTabDetails, "Details", Page::Details, Button::TabDetails},
        {touchui::kTabTag, "Tag", Page::Tag, Button::TabTag},
        {touchui::kTabTests, "Tools", Page::Tests, Button::TabTests},
    };
    uint8_t key = kKeyTab;
    for (const auto& tab : tabs) {
        const bool selected = touch_.page() == tab.page;
        const uint32_t color = touch_.pressed() == tab.button ? kPressed : selected ? kBlue : kPanel;
        fill(key, tab.rect, color);
        centered(key + 1, tab.name, tab.rect.x + tab.rect.w / 2, tab.rect.y + tab.rect.h / 2, 1,
                 selected ? kWhite : kGrey, color);
        key += 2;
    }
}

void Core2Ui::drawButtons(const tag::View& tag) {
    const Page page = touch_.page();
    const Button pressed = touch_.pressed();
    if (page == Page::Tests) {
        const bool ready = touch_.testsReady();
        const uint32_t color = ready ? kWhite : kDisabledText;
        const auto colorOf = [&](Button b) { return !ready ? kPanel : pressed == b ? kPressed : kBlue; };
        drawButton(kKeyButton, touchui::kBeep, "Beep", nullptr, colorOf(Button::Beep), color);
        drawButton(kKeyButton + 3, touchui::kSetHome, "Set", "home", pressed == Button::SetHome ? kPressed : kBlue,
                   kWhite);
        drawButton(kKeyButton + 6, touchui::kReset, "Reset", "robot", colorOf(Button::Reset), color);
        drawButton(kKeyButton + 9, touchui::kWifi, "Wi-Fi", "setup", pressed == Button::Wifi ? kPressed : kBlue, kWhite);
    } else if (page == Page::Tag) {
        const auto colorOf = [&](Button b, bool on) { return pressed == b ? kPressed : on ? kBlue : kPanel; };
        drawButton(kKeyButton, touchui::kTagToggle, tag.running ? "Stop" : "Start", nullptr,
                   colorOf(Button::TagToggle, !tag.running), kWhite);
        drawButton(kKeyButton + 3, touchui::kTagInside, "Inside", nullptr,
                   colorOf(Button::TagInside, tag.place == tag::Place::Inside), kWhite);
        drawButton(kKeyButton + 6, touchui::kTagOutside, "Outside", nullptr,
                   colorOf(Button::TagOutside, tag.place == tag::Place::Outside), kWhite);
    } else if (page == Page::ConfirmReset || page == Page::ConfirmWifi || page == Page::ConfirmHome) {
        drawButton(kKeyButton, touchui::kCancel, "Cancel", nullptr, pressed == Button::Cancel ? kPressed : kPanel, kWhite);
        const char* label = page == Page::ConfirmReset ? "Reset" : page == Page::ConfirmHome ? "Set home" : "Restart";
        drawButton(kKeyButton + 3, touchui::kConfirm, label, nullptr, pressed == Button::Confirm ? kPressed : kBlue,
                   kWhite);
    }
}

void Core2Ui::drawFrame(const UiSnapshot& snap) {
    const Page page = touch_.page();
    slots_.fill({});
    drawnBattery_ = -1;
    drawnReleaseWidth_ = 0;

    if (page == Page::Moving) {
        fillPage(kRed);
        centered(kKeyTitle, "STOP", 160, 112, 2, kWhite, kRed);
        centered(kKeyDetail, "Touch anywhere", 160, 170, 1, kWhite, kRed);
        return;
    }
    if (page == Page::Stopped) {
        fillPage(kDarkRed);
        centered(kKeyTitle, "STOPPED", 160, 40, 2, kWhite, kDarkRed);
        drawReleaseButton(0);
        return;
    }

    fillPage(kBlack);
    if (isTab(page)) {
        drawTabs();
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
        centered(kKeyTitle, title, 160, 34, 1, kWhite, kBlack);
        centered(kKeyDetail, detail, 160, 70, 0, kGrey, kBlack);
    }
    drawButtons(snap.dogTag);
    fill(kKeyStop, {0, touchui::kStopBar.y, 320, 60}, kRed, 8);
    centered(kKeyStop + 1, "STOP", 160, touchui::kStopBar.y + 30, 2, kWhite, kRed);
}

void Core2Ui::drawReleaseButton(int percent) {
    const Rect& r = touchui::kRelease;
    const int width = r.w * percent / 100;
    if (percent == 0) {
        fill(kKeyRelease, r, kPanel);
        outline(kKeyReleaseOutline, r, kWhite);
    } else if (width > drawnReleaseWidth_) {
        M5.Display.fillRect(r.x + drawnReleaseWidth_, r.y, width - drawnReleaseWidth_, r.h, kBlue);
    }
    mirror_.set(kKeyReleaseProgress, {ScreenMirror::Kind::Fill, r.x, r.y, width, r.h, 0, kBlue, ""});
    drawnReleaseWidth_ = width;
    // No text background, so the label stays readable on top of the progress fill.
    setFont(1);
    M5.Display.setTextDatum(middle_center);
    M5.Display.setTextPadding(0);
    M5.Display.setTextColor(kWhite);
    static const char* const kLabel = "Hold to release";
    M5.Display.drawString(kLabel, r.x + r.w / 2, r.y + r.h / 2);
    mirror_.set(kKeyReleaseLabel, {ScreenMirror::Kind::TextCenter, r.x + r.w / 2, r.y + r.h / 2,
                                   static_cast<int>(M5.Display.textWidth(kLabel)), 1, 0, kWhite, kLabel});
}

void Core2Ui::drawHome(const UiSnapshot& snap) {
    const bool known = snap.haveSensors && snap.sensors.capacity > 0;
    const int battery = known ? std::min(100, static_cast<int>(snap.sensors.charge * 100u / snap.sensors.capacity)) : 0;
    const uint32_t batteryColor = !known ? kGrey : battery <= 20 ? kAmber : kGreen;

    drawText(0, 12, 54, 126, 2, batteryColor, kBlack, known ? format("%d%%", battery) : "--%");
    if (drawnBattery_ != battery) {
        drawnBattery_ = battery;
        const Rect& b = kBatteryBar;
        const int level = (b.w - 4) * battery / 100;
        outline(kKeyBatteryOutline, b, kGrey);
        fill(kKeyBatteryFill, {b.x + 2, b.y + 2, level, b.h - 4}, batteryColor);
        M5.Display.fillRect(b.x + 2 + level, b.y + 2, b.w - 4 - level, b.h - 4, kBlack);
    }
    drawText(1, 12, 124, 126, 0, kGrey, kBlack,
             snap.haveSensors ? chargingStateName(snap.sensors.chargingState) : "Battery");

    const char* robot = "Not connected";
    uint32_t robotColor = kAmber;
    if (!snap.usbReady) {
        robot = "No USB module";
    } else if (snap.cdcMounted && snap.haveSensors) {
        robot = "Connected";
        robotColor = kGreen;
    } else if (snap.cdcMounted) {
        robot = "No data (asleep?)";
    } else if (snap.usbAttached) {
        robot = "Unknown USB device";
    }
    drawText(2, 148, 54, 168, 0, kGrey, kBlack, "Robot");
    drawText(3, 148, 70, 168, 0, robotColor, kBlack, robot);
    drawText(4, 148, 92, 168, 0, kGrey, kBlack, "Wi-Fi");
    drawText(5, 148, 108, 168, 0, snap.wifiConnected ? kGreen : kAmber, kBlack,
             snap.wifiConnected ? snap.ipAddress : snap.wifiSetup ? "Not set up" : "Connecting...");
    drawText(6, 148, 130, 168, 0, kGrey, kBlack, "Controlled by: " + snap.controlledBy);

    if (snap.wifiSetup) {
        drawText(7, 8, 156, 304, 0, kAmber, kBlack, "Setup: join IRobot-setup, open " + snap.ipAddress);
    } else {
        drawText(7, 8, 156, 304, 0, kWhite, kBlack, snap.lastStatus);
    }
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
    const std::string power = format("M5 battery: %.2f V   5 V output: %s", M5.Power.getBatteryVoltage() / 1000.0f,
                                     on ? "on" : "OFF");
    if (power_.empty() || !on) Serial.printf("[power] %s\r\n", power.c_str());
    power_ = power;
}

void Core2Ui::drawDetails(const UiSnapshot& snap) {
    const SensorData& s = snap.sensors;
    const auto row = [this](size_t slot, uint32_t color, const std::string& text) {
        drawText(slot, 8, 50 + static_cast<int>(slot) * 18, 304, 0, color, kBlack, text);
    };
    if (snap.haveSensors) {
        const bool bump = (s.bumpsWheeldrops & 0x03) != 0;
        const bool drop = (s.bumpsWheeldrops & 0x0C) != 0;
        const bool cliff = s.cliffLeft || s.cliffFrontLeft || s.cliffFrontRight || s.cliffRight;
        row(0, bump || drop || cliff ? kAmber : kWhite,
            format("Bump: %s   Wheel drop: %s   Cliff: %s", bump ? "YES" : "no", drop ? "YES" : "no",
                   cliff ? "YES" : "no"));
        row(1, kWhite, format("Mode: %s   %.2f V   %d mA", oiModeName(s.oiMode), s.voltage / 1000.0f, s.current));
        row(2, kWhite, format("Encoders: L %u   R %u", s.leftEncoder, s.rightEncoder));
    } else {
        row(0, kGrey, "No sensor data from the robot yet");
        row(1, kWhite, power_);
        row(2, kGrey, " ");
    }
    row(3, kWhite, format("X %.0f   Y %.0f   Driven %.0f mm", snap.pose.x, snap.pose.y, snap.travelledMm));
    row(4, kWhite, format("Frames/s: %.1f   Errors: %lu", snap.fps, static_cast<unsigned long>(snap.checksumErrors)));
    row(5, kWhite, format("Heap: %lu KB (min %lu)", static_cast<unsigned long>(snap.freeHeapBytes / 1024u),
                          static_cast<unsigned long>(snap.minFreeHeapBytes / 1024u)));
    row(6, kWhite, !snap.usbReady      ? std::string("USB: module not found")
                   : snap.usbAttached ? format("USB: %04X:%04X %s", snap.vid, snap.pid, snap.cdcMounted ? "OK" : "no serial")
                   : snap.usbDeviceSeen ? std::string("USB: device found, no answer yet")
                                        : std::string("USB: nothing on the cable"));
}

/// Measures only: nothing on this page decides whether the robot may drive.
void Core2Ui::drawTag(const tag::View& tag) {
    const uint32_t now = millis();
    const uint32_t quietS = (now - tag.signalMs) / 1000;
    std::string title = "Dog tag";
    std::string detail = "Tap Start to look for the tag";
    uint32_t color = kGrey;
    if (tag.problem) {
        title = "Bluetooth not started";
        detail = tag.problem;
        color = kAmber;
    } else if (tag.running && tag.paused) {
        title = "Paused";
        detail = "Goes on when the robot stands still";
        color = kAmber;
    } else if (tag.running && !tag.haveSignal) {
        title = "Looking for the tag...";
        detail = format("Tags nearby: %lu   No answer: %lu", static_cast<unsigned long>(tag.known),
                        static_cast<unsigned long>(tag.failedChecks));
    } else if (tag.running) {
        const bool quiet = quietS >= 15;
        title = quiet ? "No signal" : format("%d dBm", tag.rssi);
        detail = format("%lu s ago   Found %lux, new address %lu min ago", static_cast<unsigned long>(quietS),
                        static_cast<unsigned long>(tag.recognised),
                        static_cast<unsigned long>((now - tag.newAddressMs) / 60000));
        color = quiet ? kAmber : kGreen;
    }
    drawText(0, 8, 48, 304, 1, color, kBlack, title);
    drawText(1, 8, 72, 304, 0, kGrey, kBlack, detail);
    const auto row = [](const char* name, const tag::PlaceView& p) {
        if (p.count == 0) return format("%s: no data yet", name);
        return format("%s: middle %d, %d to %d   (%lu)", name, p.middle, p.low, p.high,
                      static_cast<unsigned long>(p.count));
    };
    drawText(2, 8, 90, 304, 0, kWhite, kBlack, row("Inside", tag.inside));
    drawText(3, 8, 107, 304, 0, kWhite, kBlack, row("Outside", tag.outside));
}

void Core2Ui::render(const UiSnapshot& snap) {
    const uint32_t now = millis();
    if (!snap.haveSensors) checkPower(now);
    const Page page = touch_.page();
    const Button pressed = touch_.pressed();
    const bool newPage = !drawnOnce_ || page != drawnPage_;
    // Page changes and button presses show at once; values refresh about 7 times per second.
    if (!newPage && pressed == drawnPressed_ && now - lastDrawMs_ < 150) {
        return;
    }
    lastDrawMs_ = now;

    // No startWrite() around this: the USB module must get its turn on the shared SPI bus between the shapes.
    if (newPage) {
        drawFrame(snap);
    } else if (pressed != drawnPressed_ || touch_.testsReady() != drawnReady_ || snap.dogTag.running != drawnTagRunning_ ||
               snap.dogTag.place != drawnTagPlace_) {
        if (isTab(page)) drawTabs();
        drawButtons(snap.dogTag);
    }
    drawnOnce_ = true;
    drawnPage_ = page;
    drawnPressed_ = pressed;
    drawnReady_ = touch_.testsReady();
    drawnTagRunning_ = snap.dogTag.running;
    drawnTagPlace_ = snap.dogTag.place;

    switch (page) {
        case Page::Home: drawHome(snap); break;
        case Page::Details: drawDetails(snap); break;
        case Page::Tag: drawTag(snap.dogTag); break;
        case Page::Tests:
            drawText(0, 8, 154, 304, 0, kWhite, kBlack, snap.lastStatus);
            break;
        case Page::Moving:
            drawText(0, 8, 14, 304, 1, kWhite, kRed, snap.activity);
            break;
        case Page::Stopped: {
            drawText(0, 20, 84, 280, 0, kWhite, kDarkRed, snap.lastStatus);
            const int percent = touch_.releasePercent(now);
            if (percent > 0 || drawnReleaseWidth_ > 0) drawReleaseButton(percent);
            break;
        }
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
