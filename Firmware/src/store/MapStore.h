#pragma once

#include <string>

#include "MapData.h"
#include "SleepKeeper.h"

namespace irb {

struct DeviceConfig {
    std::string wifiSsid;
    std::string wifiPassword;
    std::string serverHost;
    uint16_t serverPort = 5180;
    std::string robotId;
    std::string apiKey;
    std::string pairingToken;
    std::string tlsCertPem;
    std::string tlsKeyPem;
};

/// Persistent storage on ESP32: active map JSON in LittleFS (/active_map.json),
/// credentials & optional own-CA TLS certificate in NVS (Preferences).
class MapStore {
public:
    bool begin();

    bool loadConfig(DeviceConfig& out);
    bool saveConfig(const DeviceConfig& cfg);
    /// Asks for the Wi-Fi setup page at the next start only.
    bool requestSetup();
    /// True once after requestSetup(); reading it clears the request.
    bool takeSetupRequest();
    bool saveTlsCert(const std::string& certPem, const std::string& keyPem);

    SleepSettings loadSleepSettings();
    bool saveSleepSettings(const SleepSettings& settings);

    bool loadMap(MapData& out, std::string& error);
    bool saveMap(const MapData& map);
    int savedMapVersion();

private:
    bool fsReady_ = false;
};

}  // namespace irb
