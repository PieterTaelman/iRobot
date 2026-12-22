#pragma once

#include <WiFiClient.h>
#include <functional>
#include <string>

namespace irb {

/// Minimal RFC6455 WebSocket client connecting outgoing to ws://<server>:<port>/ws/robot
/// with exponential reconnect back-off and zero extra library dependencies.
class ServerLink {
public:
    using MessageCallback = std::function<void(const std::string& json)>;
    using VersionCallback = std::function<int()>;

    void begin(const std::string& host, uint16_t port, const std::string& robotId, const std::string& apiKey,
               const std::string& fwVersion, VersionCallback getMapVersion, MessageCallback onMessage);
    void loop();
    bool sendText(const std::string& json);
    bool isConnected() const { return connected_; }

private:
    bool connectAndHandshake();
    void readIncoming();

    std::string host_;
    uint16_t port_ = 5180;
    std::string robotId_;
    std::string apiKey_;
    std::string fwVersion_;
    VersionCallback getMapVersion_;
    MessageCallback onMessage_;

    WiFiClient client_;
    bool connected_ = false;
    uint32_t nextRetryMs_ = 0;
    uint32_t retryDelayMs_ = 2000;
};

}  // namespace irb
