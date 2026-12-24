#include "Max3421Link.h"

#include <Arduino.h>
#include <SPI.h>
#include <atomic>
#include <freertos/FreeRTOS.h>
#include <freertos/stream_buffer.h>

#include "M5_Max3421E_Usb.h"

#ifndef IRB_USB_SCK
#define IRB_USB_SCK 18
#endif
#ifndef IRB_USB_MOSI
#define IRB_USB_MOSI 23
#endif
#ifndef IRB_USB_MISO
#define IRB_USB_MISO 38
#endif
#ifndef IRB_USB_CS
#define IRB_USB_CS 19
#endif
#ifndef IRB_USB_INT
#define IRB_USB_INT 35
#endif

extern SemaphoreHandle_t max3421_intr_sem;  // from the library: wakes the task that handles the chip's interrupts

namespace {

constexpr uint8_t kModeRegister = 27 << 3;
constexpr uint8_t kLineRegister = 31 << 3;
constexpr uint8_t kModeSendsFrames = 1 << 3;

constexpr uint32_t kWriteWaitMs = 20;
constexpr size_t kReceiveBufferSize = 2048;
constexpr uint32_t kMax3421ClockHz = 26000000;  // MAX3421E maximum

// MAX3421E on the Core2 M-Bus SPI pins (IRobot-Plan.md section 3.1).
M5_USBH_Host g_usbHost(&SPI, IRB_USB_SCK, IRB_USB_MOSI, IRB_USB_MISO, IRB_USB_CS, IRB_USB_INT);
Adafruit_USBH_CDC g_serialHost;

std::atomic<bool> g_usbAttached{false};
std::atomic<bool> g_cdcMounted{false};
std::atomic<uint16_t> g_vid{0};
std::atomic<uint16_t> g_pid{0};
std::atomic<bool> g_deviceSeen{false};
StreamBufferHandle_t g_received = nullptr;  // from the USB task to the control loop
bool g_started = false;

// Takes over from the library's own interrupt task. That one rests 5 ms after every USB transfer, which is too slow for
// the robot: it sends two transfers every 15 ms, and part of the sensor data got lost.
void usbInterruptTask(void*) {
    for (;;) {
        xSemaphoreTake(max3421_intr_sem, portMAX_DELAY);
        tuh_int_handler(1, false);
        vTaskDelay(1);
    }
}

bool replaceInterruptTask() {
    // Safe here: setup() runs on the same core with a lower priority, so that task is only waiting now.
    TaskHandle_t old = xTaskGetHandle("max3421 intr");
    if (old == nullptr) return false;
    vTaskDelete(old);
    return xTaskCreatePinnedToCore(usbInterruptTask, "usb_intr", 3072, nullptr, 5, nullptr, ARDUINO_RUNNING_CORE) ==
           pdPASS;
}

void usbHostTask(void*) {
    uint32_t lastPollMs = 0;
    uint32_t lastLookMs = 0;
    for (;;) {
        // Not longer than this: without a limit the task sleeps until the next event, and never gets to the checks below.
        g_usbHost.task(10);
        const uint32_t now = millis();
        // The chip reports a new device with one short pulse on INT, and the library ignores INT while it uses the
        // SPI bus. A missed pulse would leave the robot unnoticed until the next restart, so also ask now and then.
        if (now - lastPollMs >= 10) {
            lastPollMs = now;
            xSemaphoreGive(max3421_intr_sem);
        }
        if (now - lastLookMs >= 500) {
            lastLookMs = now;
            // The library only lets the chip send USB frames after it saw a device on the data lines.
            const uint8_t mode = g_usbHost.max3421_readRegister(kModeRegister, false);
            const bool seen = (mode & kModeSendsFrames) != 0;
            if (seen != g_deviceSeen.exchange(seen)) {
                Serial.printf("[usb] %s (mode=0x%02X line=0x%02X)\r\n", seen ? "device on the cable" : "cable empty", mode,
                              g_usbHost.max3421_readRegister(kLineRegister, false));
            }
        }
        vTaskDelay(1);
    }
}

}  // namespace

// TinyUSB Host callbacks (C linkage expected by M5-Max3421E-USBShield).
extern "C" {

// Replaces the library's chip-select function (linked with -Wl,--wrap in platformio.ini).
// The library releases the SPI bus before it deselects the MAX3421E. On the Core2 the display uses the same bus
// from another task, so its pixels could reach the still-selected USB chip. Here CS goes high first.
void __wrap_tuh_max3421_spi_cs_api(uint8_t, bool active) {
    if (active) {
        SPI.beginTransaction(SPISettings(kMax3421ClockHz, MSBFIRST, SPI_MODE0));
        digitalWrite(IRB_USB_CS, LOW);
    } else {
        digitalWrite(IRB_USB_CS, HIGH);
        SPI.endTransaction();
    }
}

void tuh_mount_cb(uint8_t daddr) {
    uint16_t vid = 0;
    uint16_t pid = 0;
    tuh_vid_pid_get(daddr, &vid, &pid);
    g_vid.store(vid);
    g_pid.store(pid);
    g_usbAttached.store(true);
    Serial.printf("[usb] device mounted addr=%u VID=0x%04X PID=0x%04X\r\n", daddr, vid, pid);
}

void tuh_umount_cb(uint8_t daddr) {
    g_usbAttached.store(false);
    g_cdcMounted.store(false);
    g_vid.store(0);
    g_pid.store(0);
    Serial.printf("[usb] device unmounted addr=%u\r\n", daddr);
}

void tuh_cdc_mount_cb(uint8_t idx) {
    // The library already set 115200 8N1 with DTR and RTS on. Do not send settings from here: that waits for the robot's
    // answer inside the USB task, without a time limit. When that answer stays away, the watchdog restarts the Core2.
    g_serialHost.mount(idx);
    xStreamBufferReset(g_received);
    g_cdcMounted.store(true);
    Serial.printf("[usb] CDC-ACM mounted idx=%u (115200 8N1)\r\n", idx);
}

// The library only keeps 64 bytes and the robot sends about 100 every 15 ms. One slow round of the control loop, for
// example while it draws the screen, would lose data. So the bytes go to a larger buffer right away.
void tuh_cdc_rx_cb(uint8_t idx) {
    uint8_t buf[64];
    uint32_t n = 0;
    while ((n = tuh_cdc_read(idx, buf, sizeof(buf))) > 0) xStreamBufferSend(g_received, buf, n, 0);
}

void tuh_cdc_umount_cb(uint8_t idx) {
    g_serialHost.umount(idx);
    g_cdcMounted.store(false);
    Serial.printf("[usb] CDC-ACM unmounted idx=%u\r\n", idx);
}

void tuh_hid_report_sent_cb(uint8_t, uint8_t, uint8_t const*, uint16_t) {
}

}  // extern "C"

namespace irb {

bool Max3421Link::begin() {
    if (g_started) {
        return true;
    }

    // Deselect the module before anything else uses the SPI bus it shares with the display.
    pinMode(IRB_USB_CS, OUTPUT);
    digitalWrite(IRB_USB_CS, HIGH);

    g_received = xStreamBufferCreate(kReceiveBufferSize, 1);
    if (g_received == nullptr || !g_usbHost.begin(1)) {
        Serial.println("[usb] ERROR: MAX3421E init failed. Check SPI wiring and 3V3/5V power.");
        return false;
    }

    if (!replaceInterruptTask()) {
        Serial.println("[usb] ERROR: failed to replace the interrupt task.");
        return false;
    }

    g_serialHost.begin(115200);

    // Same core as the interrupt task, and a lower priority. That task reports a finished transfer just before
    // it marks the USB chip as free. On another core this task could ask for the next transfer in between, and the
    // library then never starts it: the robot stayed unconnected or silent.
    BaseType_t ok =
        xTaskCreatePinnedToCore(usbHostTask, "usbh_max3421", 4096, nullptr, 3, nullptr, ARDUINO_RUNNING_CORE);
    if (ok != pdPASS) {
        Serial.println("[usb] ERROR: failed to create USB host task.");
        return false;
    }

    g_started = true;
    Serial.printf("[usb] MAX3421E started (SCK=%d MOSI=%d MISO=%d CS=%d INT=%d)\r\n",
                  IRB_USB_SCK, IRB_USB_MOSI, IRB_USB_MISO, IRB_USB_CS, IRB_USB_INT);
    return true;
}

bool Max3421Link::isUsbAttached() const {
    return g_usbAttached.load();
}

bool Max3421Link::isDeviceSeen() const {
    return g_deviceSeen.load();
}

bool Max3421Link::isCdcMounted() const {
    return g_cdcMounted.load() && g_serialHost.mounted();
}

uint16_t Max3421Link::vendorId() const {
    return g_vid.load();
}

uint16_t Max3421Link::productId() const {
    return g_pid.load();
}

bool Max3421Link::write(const uint8_t* data, size_t len) {
    if (!isCdcMounted()) {
        return false;
    }
    // The library waits without a time limit when its buffer is full, which would also stop the deadman check.
    const uint32_t startMs = millis();
    while (g_serialHost.availableForWrite() < static_cast<int>(len)) {
        if (millis() - startMs >= kWriteWaitMs || !isCdcMounted()) return false;
        g_serialHost.flush();
        delay(1);
    }
    size_t written = g_serialHost.write(data, len);
    g_serialHost.flush();
    return written == len;
}

int Max3421Link::read(uint8_t* buf, size_t max) {
    if (!isCdcMounted()) {
        return -1;
    }
    return static_cast<int>(xStreamBufferReceive(g_received, buf, max, 0));
}

}  // namespace irb
