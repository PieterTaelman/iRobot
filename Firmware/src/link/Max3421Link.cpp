#include "Max3421Link.h"

#include <Arduino.h>
#include <SPI.h>
#include <atomic>

#include "M5_Max3421E_Usb.h"

#ifndef IRB_USB_SCK
#define IRB_USB_SCK 26
#endif
#ifndef IRB_USB_MOSI
#define IRB_USB_MOSI 32
#endif
#ifndef IRB_USB_MISO
#define IRB_USB_MISO 36
#endif
#ifndef IRB_USB_MISO_SHARED_PIN
#define IRB_USB_MISO_SHARED_PIN 25
#endif
#ifndef IRB_USB_CS
#define IRB_USB_CS 0
#endif
#ifndef IRB_USB_INT
#define IRB_USB_INT 33
#endif

namespace {

// MAX3421E on SPI with M5StickC Plus wiring (IRobot-Plan.md section 3.1).
M5_USBH_Host g_usbHost(&SPI, IRB_USB_SCK, IRB_USB_MOSI, IRB_USB_MISO, IRB_USB_CS, IRB_USB_INT);
Adafruit_USBH_CDC g_serialHost;

std::atomic<bool> g_usbAttached{false};
std::atomic<bool> g_cdcMounted{false};
std::atomic<uint16_t> g_vid{0};
std::atomic<uint16_t> g_pid{0};
bool g_started = false;

void usbHostTask(void*) {
    for (;;) {
        g_usbHost.task();
        vTaskDelay(1);
    }
}

}  // namespace

// TinyUSB Host callbacks (C linkage expected by M5-Max3421E-USBShield).
extern "C" {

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
    g_serialHost.mount(idx);
    // Roomba 965 OI serial settings: 115200 8N1 with DTR asserted.
    g_serialHost.setBaudrate(115200);
    g_serialHost.setDtrRts(true, false);
    g_cdcMounted.store(true);
    Serial.printf("[usb] CDC-ACM mounted idx=%u (115200 8N1, DTR on)\r\n", idx);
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

    // M5StickC Plus shares physical header pin G25/G36; leave G25 floating so G36 works cleanly as MISO.
    pinMode(IRB_USB_MISO_SHARED_PIN, INPUT);

    // CS idles HIGH so G0 is never pulled low across resets.
    pinMode(IRB_USB_CS, OUTPUT);
    digitalWrite(IRB_USB_CS, HIGH);

    if (!g_usbHost.begin(1)) {
        Serial.println("[usb] ERROR: MAX3421E init failed. Check SPI wiring and 3V3/5V power.");
        return false;
    }

    g_serialHost.begin(115200);

    // Pin TinyUSB host polling to Core 0 so the 66 Hz Roomba control loop stays deterministic on Core 1.
    BaseType_t ok = xTaskCreatePinnedToCore(usbHostTask, "usbh_max3421", 4096, nullptr, 3, nullptr, 0);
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
    size_t written = g_serialHost.write(data, len);
    g_serialHost.flush();
    return written == len;
}

int Max3421Link::read(uint8_t* buf, size_t max) {
    if (!isCdcMounted()) {
        return -1;
    }
    if (!g_serialHost.available()) {
        return 0;
    }
    size_t n = g_serialHost.read(buf, max);
    return static_cast<int>(n);
}

}  // namespace irb
