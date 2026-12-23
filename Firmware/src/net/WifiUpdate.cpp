#include "WifiUpdate.h"

#include <Arduino.h>
#include <Update.h>
#include <esp_http_server.h>
#include <esp_ota_ops.h>
#include <esp_random.h>
#include <mbedtls/md.h>

#include <algorithm>
#include <string>

#ifndef IRB_OTA_PASSWORD
#error "IRB_OTA_PASSWORD is missing: ota_password.py should set it (see platformio.ini)"
#endif

// Tells the Arduino core not to approve a new firmware right after the start: confirmRunningFirmware() does that.
extern "C" bool verifyRollbackLater() { return true; }

namespace irb {

namespace {

constexpr uint32_t kNonceValidMs = 60000;
constexpr size_t kMaxTimeouts = 3;

// Only used by the HTTP task, which handles one request at a time.
UpdateLock* g_lock = nullptr;
std::string g_nonce;
uint32_t g_nonceMs = 0;

std::string toHex(const uint8_t* data, size_t len) {
    static const char kDigits[] = "0123456789abcdef";
    std::string out;
    for (size_t i = 0; i < len; ++i) {
        out += kDigits[data[i] >> 4];
        out += kDigits[data[i] & 0x0F];
    }
    return out;
}

std::string expectedAuth(const std::string& message) {
    static const char kPassword[] = IRB_OTA_PASSWORD;
    uint8_t mac[32];
    mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), reinterpret_cast<const uint8_t*>(kPassword),
                    sizeof(kPassword) - 1, reinterpret_cast<const uint8_t*>(message.data()), message.size(), mac);
    return toHex(mac, sizeof mac);
}

/// Takes the same time for every wrong value, so the answer time gives nothing away.
bool sameText(const std::string& a, const std::string& b) {
    if (a.size() != b.size()) return false;
    uint8_t diff = 0;
    for (size_t i = 0; i < a.size(); ++i) diff |= static_cast<uint8_t>(a[i] ^ b[i]);
    return diff == 0;
}

std::string header(httpd_req_t* req, const char* name) {
    char value[80] = {};
    return httpd_req_get_hdr_value_str(req, name, value, sizeof value) == ESP_OK ? value : "";
}

esp_err_t answer(httpd_req_t* req, const char* status, const char* text) {
    Serial.printf("[update] %s\r\n", text);
    httpd_resp_set_status(req, status);
    httpd_resp_set_type(req, "text/plain");
    httpd_resp_set_hdr(req, "Connection", "close");
    return httpd_resp_sendstr(req, text);
}

esp_err_t infoHandler(httpd_req_t* req) {
    uint8_t random[16];
    esp_fill_random(random, sizeof random);
    g_nonce = toHex(random, sizeof random);
    g_nonceMs = millis();

    const std::string body = "{\"nonce\":\"" + g_nonce + "\",\"partition\":\"" +
                             esp_ota_get_running_partition()->label +
                             "\",\"confirmed\":" + (WifiUpdate::onTrial() ? "false" : "true") + "}";
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_sendstr(req, body.c_str());
}

/// Asks the control loop to stop the robot and to keep it stopped.
bool lockRobot() {
    g_lock->set(UpdateLock::State::Requested);
    for (int i = 0; i < 200; ++i) {
        const auto state = g_lock->state();
        if (state == UpdateLock::State::Locked) return true;
        if (state == UpdateLock::State::Denied) break;
        delay(10);
    }
    // Failed also undoes a lock that came just too late.
    g_lock->set(UpdateLock::State::Failed);
    return false;
}

/// Writes the request body to the free partition. Returns an error text, or nullptr when all is well.
const char* receiveImage(httpd_req_t* req, const std::string& sha256) {
    if (req->content_len == 0 || !Update.begin(req->content_len)) return "No room for this firmware";

    mbedtls_md_context_t hash;
    mbedtls_md_init(&hash);
    if (mbedtls_md_setup(&hash, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 0) != 0) {
        Update.abort();
        return "Not enough memory";
    }
    mbedtls_md_starts(&hash);

    static uint8_t buf[2048];
    const char* error = nullptr;
    size_t left = req->content_len;
    size_t timeouts = 0;
    while (left > 0 && !error) {
        const int n = httpd_req_recv(req, reinterpret_cast<char*>(buf), std::min(left, sizeof buf));
        if (n == HTTPD_SOCK_ERR_TIMEOUT && ++timeouts < kMaxTimeouts) continue;
        if (n <= 0) {
            error = "Connection lost during the update";
            break;
        }
        timeouts = 0;
        mbedtls_md_update(&hash, buf, n);
        if (Update.write(buf, n) != static_cast<size_t>(n)) error = "Writing the firmware failed";
        left -= n;
    }
    uint8_t digest[32];
    mbedtls_md_finish(&hash, digest);
    mbedtls_md_free(&hash);

    if (!error && !sameText(toHex(digest, sizeof digest), sha256)) error = "The firmware does not match its hash";
    if (error) {
        Update.abort();
        return error;
    }
    return Update.end() ? nullptr : "This is not a valid firmware";
}

esp_err_t uploadHandler(httpd_req_t* req) {
    const std::string nonce = g_nonce;
    g_nonce.clear();
    const std::string sha256 = header(req, "X-Sha256");
    if (nonce.empty() || millis() - g_nonceMs > kNonceValidMs || sha256.size() != 64 ||
        !sameText(header(req, "X-Auth"), expectedAuth(nonce + sha256))) {
        delay(500);  // slows down guessing
        answer(req, "403 Forbidden", "Wrong update password");
        return ESP_FAIL;  // closes the connection without reading the rest
    }
    if (!lockRobot()) {
        answer(req, "409 Conflict", "The robot is busy or moving");
        return ESP_FAIL;
    }

    if (const char* error = receiveImage(req, sha256)) {
        g_lock->set(UpdateLock::State::Failed);
        answer(req, "400 Bad Request", error);
        return ESP_FAIL;
    }
    answer(req, "200 OK", "Update received, restarting");
    delay(500);
    ESP.restart();
    return ESP_OK;
}

}  // namespace

void WifiUpdate::begin(void* httpServer, UpdateLock& lock) {
    if (!httpServer) return;
    g_lock = &lock;

    httpd_uri_t info{};
    info.uri = "/update";
    info.method = HTTP_GET;
    info.handler = infoHandler;
    httpd_register_uri_handler(httpServer, &info);

    httpd_uri_t upload{};
    upload.uri = "/update";
    upload.method = HTTP_POST;
    upload.handler = uploadHandler;
    httpd_register_uri_handler(httpServer, &upload);
}

void WifiUpdate::confirmRunningFirmware() { esp_ota_mark_app_valid_cancel_rollback(); }

bool WifiUpdate::onTrial() {
    esp_ota_img_states_t state = ESP_OTA_IMG_UNDEFINED;
    return esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
           state == ESP_OTA_IMG_PENDING_VERIFY;
}

}  // namespace irb
