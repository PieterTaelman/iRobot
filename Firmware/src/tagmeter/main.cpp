// Tag meter: a separate program for the Core2 that measures the dog's tag. It does not talk to the robot.
//
// Goal: find out whether the signal tells inside from outside, before the robot depends on it.
// Touch "Inside" or "Outside" to say where the tag is. The screen then shows the measurements of both places, and
// every measurement also goes to the serial port as one CSV line.

#include <Arduino.h>
#include <M5Unified.h>
#include <NimBLEDevice.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>

#include "TagFinder.h"

namespace {

constexpr uint32_t kConnectTimeoutMs = 5000;
constexpr uint32_t kDrawMs = 500;
constexpr uint32_t kResetHoldMs = 1500;
constexpr int kButtonTop = 180;

// RGB888 colors: the display library reads a uint32_t as RGB888 and an int as RGB565.
constexpr uint32_t kInsideColor = 0xB01818u;
constexpr uint32_t kOutsideColor = 0x18803Cu;
constexpr uint32_t kIdleButton = 0x26323Cu;

struct Sighting {
    uint64_t address;
    uint8_t addressType;
    int8_t rssi;
    tag::Frame frame;
};

enum Place : uint8_t { kInside = 0, kOutside = 1, kNoPlace = 2 };
constexpr const char* kPlaceNames[] = {"inside", "outside", "none"};

QueueHandle_t g_sightings = nullptr;
tag::Tracker g_tracker;
tag::SignalStats g_stats[2];
Place g_place = kNoPlace;

bool g_haveSignal = false;
int g_rssi = 0;
tag::Frame g_frame = tag::Frame::None;
uint32_t g_signalMs = 0;
uint32_t g_changeMs = 0;
uint32_t g_failedChecks = 0;
bool g_checking = false;

M5Canvas g_canvas(&M5.Display);

// Runs in the Bluetooth task, so it only hands the sighting over to loop().
class ScanCallbacks : public NimBLEScanCallbacks {
    void onResult(const NimBLEAdvertisedDevice* device) override {
        if (!device->haveManufacturerData()) return;
        const std::string data = device->getManufacturerData();
        const tag::Frame frame = tag::findMyFrame(reinterpret_cast<const uint8_t*>(data.data()), data.size());
        if (frame == tag::Frame::None) return;
        const Sighting s{static_cast<uint64_t>(device->getAddress()), device->getAddressType(), device->getRSSI(),
                         frame};
        xQueueSend(g_sightings, &s, 0);
    }
};
ScanCallbacks g_scanCallbacks;

// Find My tags use random addresses, so only that kind is asked.
tag::CheckResult readBrand(uint64_t address) {
    NimBLEClient* client = NimBLEDevice::createClient(NimBLEAddress(address, BLE_ADDR_RANDOM));
    if (client == nullptr) return tag::CheckResult::Failed;
    client->setConnectTimeout(kConnectTimeoutMs);

    tag::CheckResult result = tag::CheckResult::Failed;
    if (client->connect()) {
        NimBLERemoteService* service = client->getService(tag::kInfoService);
        if (service != nullptr) {
            NimBLERemoteCharacteristic* brand = service->getCharacteristic(tag::kBrandCharacteristic);
            const std::string text = brand != nullptr ? std::string(brand->readValue()) : std::string();
            // An empty answer means that the tag hung up too early, so it is tried again later.
            if (!text.empty()) {
                result = tag::isRebelBrand(text) ? tag::CheckResult::Ours : tag::CheckResult::Other;
                Serial.printf("# brand: %s\r\n", text.c_str());
            }
        }
    }
    NimBLEDevice::deleteClient(client);
    return result;
}

void startScan() { NimBLEDevice::getScan()->start(0, false, true); }

void handleSighting(const Sighting& s, uint32_t now) {
    if (s.addressType != BLE_ADDR_RANDOM) return;
    if (g_tracker.seen(s.address, s.rssi, now) != tag::Verdict::Ours) return;
    g_haveSignal = true;
    g_rssi = s.rssi;
    g_frame = s.frame;
    g_signalMs = now;
    if (g_place != kNoPlace) g_stats[g_place].add(s.rssi);
    Serial.printf("%lu,%s,%d,%s,%lu\r\n", static_cast<unsigned long>(now), kPlaceNames[g_place], s.rssi,
                  s.frame == tag::Frame::Long ? "long" : "short",
                  static_cast<unsigned long>(g_tracker.recognised()));
}

void drawPlace(int x, Place place, const char* name, uint32_t color) {
    const tag::SignalStats& s = g_stats[place];
    g_canvas.setTextDatum(top_left);
    g_canvas.setTextColor(TFT_WHITE);
    g_canvas.setFont(&fonts::FreeSans9pt7b);
    if (s.count() > 0) {
        g_canvas.drawString(String("middle ") + s.percentile(50) + " dBm", x + 6, 112);
        // 10 to 90 percent, so that one odd measurement does not hide the difference between the places.
        g_canvas.drawString(String(s.percentile(10)) + " to " + s.percentile(90), x + 6, 132);
        g_canvas.drawString(String(s.count()) + " measured", x + 6, 152);
    } else {
        g_canvas.drawString("no data yet", x + 6, 112);
    }
    const bool active = g_place == place;
    g_canvas.fillRoundRect(x + 4, kButtonTop, 152, 56, 8, active ? color : kIdleButton);
    g_canvas.setFont(&fonts::FreeSansBold12pt7b);
    g_canvas.setTextDatum(middle_center);
    g_canvas.drawString(name, x + 80, kButtonTop + 28);
}

void draw(uint32_t now) {
    g_canvas.fillSprite(TFT_BLACK);
    g_canvas.setTextColor(TFT_WHITE);
    g_canvas.setTextDatum(top_left);
    if (g_haveSignal) {
        g_canvas.setFont(&fonts::FreeSansBold24pt7b);
        g_canvas.drawString(String(g_rssi) + " dBm", 8, 6);
        g_canvas.setFont(&fonts::FreeSans9pt7b);
        g_canvas.drawString(String((now - g_signalMs) / 1000) + " s ago, " +
                                (g_frame == tag::Frame::Long ? "long" : "short") + " message",
                            8, 52);
        g_canvas.drawString("Found " + String(g_tracker.recognised()) + "x, new address " +
                                String((now - g_changeMs) / 60000) + " min ago",
                            8, 74);
    } else {
        g_canvas.setFont(&fonts::FreeSansBold12pt7b);
        g_canvas.drawString(g_checking ? "Asking a tag..." : "Looking for the tag", 8, 10);
        g_canvas.setFont(&fonts::FreeSans9pt7b);
        g_canvas.drawString("Tags nearby: " + String(g_tracker.known()) + ", no answer: " + String(g_failedChecks),
                            8, 44);
    }
    drawPlace(0, kInside, "Inside", kInsideColor);
    drawPlace(160, kOutside, "Outside", kOutsideColor);
    g_canvas.pushSprite(0, 0);
}

// A tap chooses the place, or stops counting when that place was already chosen. Holding a button clears its numbers.
void handleTouch() {
    const auto touch = M5.Touch.getDetail(0);
    if (touch.base_y < kButtonTop) return;
    const Place place = touch.base_x < 160 ? kInside : kOutside;
    if (touch.wasHold()) {
        g_stats[place].clear();
    } else if (touch.wasClicked()) {
        g_place = g_place == place ? kNoPlace : place;
    }
}

void checkOneTag(uint32_t now) {
    uint64_t address = 0;
    if (!g_tracker.nextToCheck(now, address)) return;
    // The radio cannot listen and connect at the same time.
    NimBLEDevice::getScan()->stop();
    g_checking = true;
    draw(now);
    const tag::CheckResult result = readBrand(address);
    g_checking = false;
    const uint32_t done = millis();
    const uint32_t before = g_tracker.recognised();
    g_tracker.checked(address, result, done);
    if (g_tracker.recognised() != before) g_changeMs = done;
    if (result == tag::CheckResult::Failed) ++g_failedChecks;
    startScan();
}

}  // namespace

void setup() {
    auto cfg = M5.config();
    M5.begin(cfg);
    Serial.begin(115200);
    M5.Touch.setHoldThresh(kResetHoldMs);
    g_canvas.setColorDepth(8);
    g_canvas.createSprite(M5.Display.width(), M5.Display.height());

    g_sightings = xQueueCreate(64, sizeof(Sighting));
    Serial.println("ms,place,rssi,message,addresses");

    NimBLEDevice::init("");
    NimBLEScan* scan = NimBLEDevice::getScan();
    scan->setScanCallbacks(&g_scanCallbacks, true);  // true: every advertisement counts, not only the first
    scan->setActiveScan(false);
    scan->setInterval(100);
    scan->setWindow(100);
    scan->setMaxResults(0);  // the callback is enough, a list would only fill the memory
    startScan();
}

void loop() {
    static uint32_t lastDrawMs = 0;
    M5.update();
    handleTouch();

    Sighting s;
    while (xQueueReceive(g_sightings, &s, 0) == pdTRUE) handleSighting(s, millis());
    checkOneTag(millis());

    const uint32_t now = millis();
    if (now - lastDrawMs >= kDrawMs) {
        lastDrawMs = now;
        draw(now);
    }
    delay(10);
}
