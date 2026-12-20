#pragma once

#include <string>

#include "store/MapStore.h"

namespace irb {

/// Connects to configured Wi-Fi STA + advertises irobot.local via mDNS.
/// Falls back to captive setup AP "IRobot-setup" when credentials are missing or connection fails.
class WifiSetup {
public:
    void begin(MapStore& store, DeviceConfig& cfg);
    void loop();

    bool isConnected() const;
    bool isApMode() const { return apMode_; }
    std::string ipAddress() const;

private:
    void startSetupAp();

    MapStore* store_ = nullptr;
    DeviceConfig* cfg_ = nullptr;
    bool apMode_ = false;
    uint32_t lastReconnectAttemptMs_ = 0;
};

}  // namespace irb
