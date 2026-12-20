#pragma once

#include <functional>
#include <string>

namespace irb {

/// Direct HTTPS + WebSocket server (wss://irobot.local/ws) using ESP-IDF esp_https_server
/// when own-CA cert/key are stored in NVS (falls back to HTTP/WS on port 80 otherwise).
/// Allows one active controller at a time and answers CORS + Private Network Access preflights.
class DirectServer {
public:
    using MessageCallback = std::function<void(const std::string& json)>;

    bool begin(const std::string& certPem, const std::string& keyPem, const std::string& pairingToken,
               MessageCallback onMessage);
    void sendText(const std::string& json);
    bool hasClient() const { return activeFd_ >= 0; }
    bool isTls() const { return tlsActive_; }
    /// The httpd_handle_t, for other pages on the same server. nullptr when it did not start.
    void* handle() const { return server_; }

private:
    void* server_ = nullptr;
    int activeFd_ = -1;
    bool authed_ = false;
    bool tlsActive_ = false;
    std::string pairingToken_;
    MessageCallback onMessage_;

    static int statusHandler(void* req);
    static int optionsHandler(void* req);
    static int wsHandler(void* req);
};

}  // namespace irb
