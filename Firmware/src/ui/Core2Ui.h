#pragma once

#include <M5Unified.h>

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

#include "Odometry.h"
#include "Radar.h"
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
    const char* firmwareVersion = "";
    tag::View tags;
};

/// M5Stack Core2 320x240 touch display and speaker.
///
/// Two tabs (Home, Tools), each with a few pages that the arrows go through. While the robot moves the whole screen is
/// the stop target. The side power button always stops. touchui::TouchScreen holds the rules; this class reads the touch
/// panel and draws in the colors and letters of the web app.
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

    void loadFonts();
    void drawFrame(const UiSnapshot& snap);
    void drawTabs();
    void drawPageHeader();
    void drawArrows();
    void drawButtons(const tag::View& tag);
    void drawPage(const UiSnapshot& snap, uint32_t now);
    void drawStatus(const UiSnapshot& snap);
    void drawSensors(const UiSnapshot& snap);
    void drawPosition(const UiSnapshot& snap);
    void drawUsb(const UiSnapshot& snap);
    void drawSystem(const UiSnapshot& snap);
    void drawRadar(const tag::View& tag, uint32_t now);
    void drawRadarPicture(uint8_t litRings, bool scanning, uint32_t now);
    void drawMessage(size_t slot, uint32_t color, const std::string& text);
    void checkPower(uint32_t now);

    // Every shape goes to the display and to the mirror. `key` names its place on the page, `behind` is the color
    // around a rounded shape.
    void fillPage(uint32_t color);
    void fill(uint8_t key, const touchui::Rect& r, uint32_t color, int radius, uint32_t behind);
    void centered(uint8_t key, const char* text, int x, int y, int size, uint32_t color, uint32_t background);
    void drawButton(uint8_t key, const touchui::Rect& r, const char* label, uint32_t color, uint32_t textColor);
    /// A bar that is filled for `percent`. The track must already be on the page.
    void drawMeter(uint8_t key, const touchui::Rect& track, int percent, uint32_t color, uint32_t trackColor,
                   uint32_t behind);
    void drawDot(uint8_t key, int x, int y, uint32_t color);
    /// One of the `rows` lines on a full card: a grey name with its value.
    void drawRow(int row, int rows, const char* name, const std::string& value, uint32_t color);

    /// Draws one text, but only when it changed (the display shares its SPI bus with the USB module).
    /// `size` 0 is the small font, 1 medium, 2 large.
    void drawText(size_t slot, int x, int y, int width, int size, uint32_t color, uint32_t background,
                  const std::string& text);

    /// Copies what was drawn since the last time from memory to the display.
    void showChanges();

    // Pages are drawn in memory first. That gives smooth edges without flicker, and without reading the display.
    M5Canvas canvas_;
    lgfx::LGFXBase* gfx_ = nullptr;
    std::vector<touchui::Rect> changes_;
    std::array<lgfx::PointerWrapper, 3> fontData_;
    std::array<lgfx::VLWfont, 3> smoothFonts_;
    std::array<const lgfx::IFont*, 3> fonts_{};

    touchui::TouchScreen touch_;
    ScreenMirror mirror_;
    std::array<Slot, kSlotCount> slots_{};
    touchui::Page drawnPage_ = touchui::Page::Status;
    touchui::Button drawnPressed_ = touchui::Button::None;
    bool drawnReady_ = false;
    bool drawnTagRunning_ = false;
    bool drawnTagProblem_ = false;
    radar::Pixel* radarPixels_ = nullptr;
    bool drawnOnce_ = false;
    uint32_t lastDrawMs_ = 0;
    std::string power_;
    uint32_t lastPowerMs_ = 0;
    bool portOff_ = false;
    uint32_t portOffMs_ = 0;
};

}  // namespace irb
