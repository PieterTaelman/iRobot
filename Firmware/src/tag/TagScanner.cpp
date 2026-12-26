#include "TagScanner.h"

#include <Arduino.h>
#include <NimBLEDevice.h>
#include <esp_bt.h>
#include <freertos/queue.h>

#include <string>

namespace irb {

namespace {

constexpr uint32_t kConnectTimeoutMs = 3000;
constexpr uint32_t kPublishMs = 250;
// Bluetooth's own block is already set aside when the Core2 starts, and its lists live in PSRAM. What it still takes
// from the internal memory is mostly the stacks of three tasks, about 25 KB. The rest stays free for Wi-Fi.
constexpr uint32_t kMinFreeHeap = 50 * 1024;

struct Sighting {
    uint64_t address;
    int8_t rssi;
    tag::Model model;
};

QueueHandle_t g_sightings = nullptr;

// Runs in the Bluetooth task, so it only hands the sighting over.
class ScanCallbacks : public NimBLEScanCallbacks {
    void onResult(const NimBLEAdvertisedDevice* device) override {
        // Find My tags use random addresses, so the other kind is never the tag.
        if (!device->haveManufacturerData() || device->getAddressType() != BLE_ADDR_RANDOM) return;
        const std::string data = device->getManufacturerData();
        const auto* bytes = reinterpret_cast<const uint8_t*>(data.data());
        if (tag::findMyFrame(bytes, data.size()) == tag::Frame::None) return;
        const Sighting s{static_cast<uint64_t>(device->getAddress()), device->getRSSI(),
                         tag::findMyModel(bytes, data.size())};
        xQueueSend(g_sightings, &s, 0);
    }
};
ScanCallbacks g_scanCallbacks;

}  // namespace

void TagScanner::releaseUnusedMemory() { esp_bt_controller_mem_release(ESP_BT_MODE_CLASSIC_BT); }

void TagScanner::start() {
    problem_ = nullptr;
    if (!started_) {
        if (ESP.getFreeHeap() < kMinFreeHeap) {
            snprintf(memoryText_, sizeof memoryText_, "%lu KB memory free, %lu KB needed",
                     static_cast<unsigned long>(ESP.getFreeHeap() / 1024),
                     static_cast<unsigned long>(kMinFreeHeap / 1024));
            problem_ = memoryText_;
            Serial.printf("[tag] not started: %s\r\n", memoryText_);
            return;
        }
        if (!viewMutex_) viewMutex_ = xSemaphoreCreateMutex();
        if (!g_sightings) g_sightings = xQueueCreate(32, sizeof(Sighting));
        if (!viewMutex_ || !g_sightings ||
            xTaskCreatePinnedToCore(taskEntry, "tag", 6144, this, 1, nullptr, 0) != pdPASS) {
            problem_ = "Not enough free memory";
            return;
        }
        started_ = true;
    }
    place_ = tag::Place::None;
    clear_ = true;
    wanted_ = true;
}

void TagScanner::choosePlace(tag::Place place) {
    if (wanted_) place_ = place_ == place ? tag::Place::None : place;
}

tag::View TagScanner::view() const {
    tag::View v;
    if (started_) {
        xSemaphoreTake(viewMutex_, portMAX_DELAY);
        v = view_;
        xSemaphoreGive(viewMutex_);
    }
    v.running = wanted_;
    v.paused = paused_;
    v.place = place_;
    v.problem = problem_;
    return v;
}

void TagScanner::taskEntry(void* self) { static_cast<TagScanner*>(self)->run(); }

bool TagScanner::beginBluetooth() {
    if (!NimBLEDevice::init("")) return false;
    NimBLEScan* scan = NimBLEDevice::getScan();
    scan->setScanCallbacks(&g_scanCallbacks, true);  // true: every advertisement counts, not only the first
    scan->setActiveScan(false);
    // Listens half of the time, so Wi-Fi gets the other half.
    scan->setInterval(100);
    scan->setWindow(50);
    scan->setMaxResults(0);  // the callback is enough, a list would only fill the memory
    return true;
}

void TagScanner::run() {
    const uint32_t heapBefore = ESP.getFreeHeap();
    const bool ready = beginBluetooth();
    Serial.printf("[tag] Bluetooth %s, free memory %lu -> %lu KB\r\n", ready ? "started" : "FAILED",
                  static_cast<unsigned long>(heapBefore / 1024), static_cast<unsigned long>(ESP.getFreeHeap() / 1024));
    if (!ready) {
        problem_ = "Restart the Core2 and try again";
        wanted_ = false;
    }
    uint32_t lastPublishMs = 0;
    for (;;) {
        // Without Bluetooth the task stays and turns every new start back into the message.
        if (!ready && wanted_) {
            problem_ = "Restart the Core2 and try again";
            wanted_ = false;
        }
        if (clear_.exchange(false)) {
            tracker_.newScan();
            inside_.clear();
            outside_.clear();
            work_ = {};
        }
        if (ready) {
            NimBLEScan* scan = NimBLEDevice::getScan();
            if (active() && !scan->isScanning()) {
                scan->start(0, false, true);
            } else if (!active() && scan->isScanning()) {
                scan->stop();
            }
            readSightings();
            if (active()) checkOneTag();
        }
        if (millis() - lastPublishMs >= kPublishMs) {
            lastPublishMs = millis();
            publish();
        }
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

void TagScanner::readSightings() {
    Sighting s;
    while (xQueueReceive(g_sightings, &s, 0) == pdTRUE) {
        const uint32_t now = millis();
        const uint32_t before = tracker_.recognised();
        if (tracker_.seen(s.address, s.rssi, now, s.model) != tag::Verdict::Ours) continue;
        if (tracker_.recognised() != before) work_.newAddressMs = now;
        work_.haveSignal = true;
        work_.rssi = s.rssi;
        work_.signalMs = now;
        if (place_ == tag::Place::Inside) inside_.add(s.rssi);
        if (place_ == tag::Place::Outside) outside_.add(s.rssi);
    }
}

void TagScanner::checkOneTag() {
    uint64_t address = 0;
    if (!tracker_.nextToCheck(millis(), address)) return;
    // The radio cannot scan and connect at the same time. run() starts the scan again.
    NimBLEDevice::getScan()->stop();
    std::string brand;
    const tag::CheckResult result = readBrand(address, brand);
    // An attempt that was cut off by a pause says nothing about the tag.
    if (result == tag::CheckResult::Failed && !active()) return;
    const uint32_t now = millis();
    const uint32_t before = tracker_.recognised();
    tracker_.checked(address, result, now, brand);
    if (tracker_.recognised() != before) {
        work_.newAddressMs = now;
        Serial.printf("[tag] recognised, address %lu\r\n", static_cast<unsigned long>(tracker_.recognised()));
    }
    if (result == tag::CheckResult::Failed) ++work_.failedChecks;
}

tag::CheckResult TagScanner::readBrand(uint64_t address, std::string& text) {
    NimBLEClient* client = NimBLEDevice::createClient(NimBLEAddress(address, BLE_ADDR_RANDOM));
    if (client == nullptr) return tag::CheckResult::Failed;
    client->setConnectTimeout(kConnectTimeoutMs);

    // Does not wait inside the library, so a robot that starts to move ends the attempt at once.
    const uint32_t startMs = millis();
    bool connecting = client->connect(true, true);
    while (connecting && !client->isConnected()) {
        if (!active() || millis() - startMs > kConnectTimeoutMs) {
            client->cancelConnect();
            connecting = false;
        }
        vTaskDelay(pdMS_TO_TICKS(20));
    }

    tag::CheckResult result = tag::CheckResult::Failed;
    if (connecting) {
        NimBLERemoteService* service = client->getService(tag::kInfoService);
        NimBLERemoteCharacteristic* brand =
            service != nullptr ? service->getCharacteristic(tag::kBrandCharacteristic) : nullptr;
        text = brand != nullptr ? std::string(brand->readValue()) : std::string();
        // An empty answer means that the tag hung up too early, so it is tried again later.
        if (!text.empty()) result = tag::isRebelBrand(text) ? tag::CheckResult::Ours : tag::CheckResult::Other;
    }
    NimBLEDevice::deleteClient(client);
    return result;
}

void TagScanner::publish() {
    work_.recognised = tracker_.recognised();
    work_.known = tracker_.known();
    work_.inside = tag::summarize(inside_);
    work_.outside = tag::summarize(outside_);
    work_.nearbyCount = tracker_.nearby(millis(), work_.nearby);
    xSemaphoreTake(viewMutex_, portMAX_DELAY);
    view_ = work_;
    xSemaphoreGive(viewMutex_);
}

}  // namespace irb
