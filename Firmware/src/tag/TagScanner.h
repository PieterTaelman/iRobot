#pragma once

#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

#include <atomic>

#include "TagFinder.h"

namespace irb {

/// Listens for the dog's Bluetooth tag in its own task on the network core, so the control loop never waits for it.
/// Bluetooth starts at the first start(), because it takes memory that the robot does not need otherwise.
class TagScanner {
public:
    /// Call once at the start. Gives memory to the rest of the firmware that only the older kind of Bluetooth needs.
    static void releaseUnusedMemory();
    /// Starts a new measurement with empty numbers. On failure view().problem tells why.
    void start();
    void stop() { wanted_ = false; }
    bool running() const { return wanted_; }
    /// Call every loop: a paused scanner leaves the radio to Wi-Fi.
    void setPaused(bool paused) { paused_ = paused; }
    /// Choosing the same place again stops counting.
    void choosePlace(tag::Place place);
    tag::View view() const;

private:
    static void taskEntry(void* self);
    void run();
    bool beginBluetooth();
    void readSightings();
    void checkOneTag();
    tag::CheckResult readBrand(uint64_t address, std::string& text);
    void publish();
    bool active() const { return wanted_ && !paused_; }

    std::atomic<bool> wanted_{false};
    std::atomic<bool> paused_{false};
    std::atomic<bool> clear_{false};
    std::atomic<tag::Place> place_{tag::Place::None};
    std::atomic<const char*> problem_{nullptr};
    char memoryText_[48] = "";  // written and shown by the control loop only
    bool started_ = false;

    // Only used by the task.
    tag::Tracker tracker_;
    tag::SignalStats inside_;
    tag::SignalStats outside_;
    tag::View work_;

    SemaphoreHandle_t viewMutex_ = nullptr;
    tag::View view_;
};

}  // namespace irb
