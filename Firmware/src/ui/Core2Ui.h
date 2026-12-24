#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

#include "Odometry.h"
#include "ScreenMirror.h"
#include "Sensors.h"
#include "TagFinder.h"
#include "TouchScreen.h"

namespace irb {

struct UiSnapshot {
    bool usbReady = false;
    bool usbAttached = false;
    bool usbDeviceSeen = false;
    bool cdcMounted = false;
    uint16_t vid = 0;
    uint16_t pid = 0;
    bool haveSensors = false;
    SensorData sensors{};
    Pose pose{};
    double travelledMm = 0.0;
    uint32_t checksumErrors = 0;
    float fps = 0.0f;
    uint32_t freeHeapBytes = 0;
    uint32_t minFreeHeapBytes = 0;
    bool wifiConnected = false;
    bool wifiSetup = false;  // the IRobot-setup access point is on
    std::string ipAddress;
    std::string controlledBy;  // "Server", "App" or "-"
    std::string activity;      // what the robot does while it moves
    std::string lastStatus;
    tag::View dogTag;
};

/// M5Stack Core2 320x240 touch display and speaker.
///
/// Four tabs (Home, Details, Tag, Tools) with a red STOP bar below them. While the robot moves the whole screen is the
/// stop target. The side power button also stops. touchui::TouchScreen holds the rules; this class reads the touch
/// panel and draws.
class Core2Ui {
public:
    void begin();
    touchui::Action poll(const touchui::Status& status);
    void render(const UiSnapshot& snap);
    /// Takes the 5 V off the USB port for a moment, like a cable that is unplugged and plugged in.
    void restartUsbPort();
    /// What is on the screen now, for the web app.
    ScreenMirror& mirror() { return mirror_; }
    void beepOk();
    void beepError();
    void beepClick();

private:
    static constexpr size_t kSlotCount = 10;

    struct Slot {
        std::string text;
        uint32_t color = 0;
    };

    void drawFrame(const UiSnapshot& snap);
    void drawTabs();
    void drawButtons(const tag::View& tag);
    void drawTag(const tag::View& tag);
    void drawHome(const UiSnapshot& snap);
    void drawDetails(const UiSnapshot& snap);
    void checkPower(uint32_t now);
    void drawReleaseButton(int percent);

    // Every shape goes to the display and to the mirror. `key` names its place on the page.
    void fillPage(uint32_t color);
    void fill(uint8_t key, const touchui::Rect& r, uint32_t color, int radius = 0);
    void outline(uint8_t key, const touchui::Rect& r, uint32_t color);
    void centered(uint8_t key, const char* text, int x, int y, int size, uint32_t color, uint32_t background);
    void drawButton(uint8_t key, const touchui::Rect& r, const char* line1, const char* line2, uint32_t color,
                    uint32_t textColor);

    /// Draws one text, but only when it changed (the display shares its SPI bus with the USB module).
    /// `size` 0 is the small font, 1 medium, 2 large.
    void drawText(size_t slot, int x, int y, int width, int size, uint32_t color, uint32_t background,
                  const std::string& text);

    touchui::TouchScreen touch_;
    ScreenMirror mirror_;
    std::array<Slot, kSlotCount> slots_{};
    touchui::Page drawnPage_ = touchui::Page::Home;
    touchui::Button drawnPressed_ = touchui::Button::None;
    bool drawnReady_ = false;
    bool drawnTagRunning_ = false;
    tag::Place drawnTagPlace_ = tag::Place::None;
    bool drawnOnce_ = false;
    int drawnReleaseWidth_ = 0;
    int drawnBattery_ = -1;
    uint32_t lastDrawMs_ = 0;
    std::string power_;
    uint32_t lastPowerMs_ = 0;
    bool portOff_ = false;
    uint32_t portOffMs_ = 0;
};

}  // namespace irb
