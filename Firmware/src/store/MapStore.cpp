#include "MapStore.h"

#include <LittleFS.h>
#include <Preferences.h>

namespace irb {

namespace {
constexpr const char* kPrefsNamespace = "irobot";
constexpr const char* kMapPath = "/active_map.json";
}  // namespace

bool MapStore::begin() {
    fsReady_ = LittleFS.begin(true);
    return fsReady_;
}

bool MapStore::loadConfig(DeviceConfig& out) {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, true)) {
        return false;
    }
    out.wifiSsid = prefs.getString("ssid", "").c_str();
    out.wifiPassword = prefs.getString("wpass", "").c_str();
    out.serverHost = prefs.getString("shost", "").c_str();
    out.serverPort = prefs.getUShort("sport", 5180);
    out.robotId = prefs.getString("rid", "").c_str();
    out.apiKey = prefs.getString("akey", "").c_str();
    out.pairingToken = prefs.getString("ptok", "").c_str();
    out.tlsCertPem = prefs.getString("cert", "").c_str();
    out.tlsKeyPem = prefs.getString("pkey", "").c_str();
    prefs.end();
    return true;
}

bool MapStore::saveConfig(const DeviceConfig& cfg) {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, false)) {
        return false;
    }
    prefs.putString("ssid", cfg.wifiSsid.c_str());
    prefs.putString("wpass", cfg.wifiPassword.c_str());
    prefs.putString("shost", cfg.serverHost.c_str());
    prefs.putUShort("sport", cfg.serverPort);
    prefs.putString("rid", cfg.robotId.c_str());
    prefs.putString("akey", cfg.apiKey.c_str());
    prefs.putString("ptok", cfg.pairingToken.c_str());
    prefs.end();
    return true;
}

bool MapStore::requestSetup() {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, false)) {
        return false;
    }
    const bool ok = prefs.putBool("setup", true) > 0;
    prefs.end();
    return ok;
}

bool MapStore::takeSetupRequest() {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, false)) {
        return false;
    }
    const bool requested = prefs.getBool("setup", false);
    if (requested) {
        prefs.remove("setup");
    }
    prefs.end();
    return requested;
}

bool MapStore::saveTlsCert(const std::string& certPem, const std::string& keyPem) {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, false)) {
        return false;
    }
    prefs.putString("cert", certPem.c_str());
    prefs.putString("pkey", keyPem.c_str());
    prefs.end();
    return true;
}

SleepSettings MapStore::loadSleepSettings() {
    SleepSettings settings;
    Preferences prefs;
    if (prefs.begin(kPrefsNamespace, true)) {
        settings = SleepSettings::limited(prefs.getInt("slpmin", settings.awakeMinutes),
                                          prefs.getInt("slpbat", settings.minBatteryPercent));
        prefs.end();
    }
    return settings;
}

bool MapStore::saveSleepSettings(const SleepSettings& settings) {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, false)) {
        return false;
    }
    const bool ok = prefs.putInt("slpmin", settings.awakeMinutes) > 0 &&
                    prefs.putInt("slpbat", settings.minBatteryPercent) > 0;
    prefs.end();
    return ok;
}

bool MapStore::loadMap(MapData& out, std::string& error) {
    if (!fsReady_ || !LittleFS.exists(kMapPath)) {
        error = "no saved map";
        return false;
    }
    File f = LittleFS.open(kMapPath, "r");
    if (!f) {
        error = "failed to open map file";
        return false;
    }
    std::string content;
    content.reserve(f.size());
    while (f.available()) {
        content.push_back(static_cast<char>(f.read()));
    }
    f.close();
    return out.fromJson(content, error);
}

bool MapStore::saveMap(const MapData& map) {
    if (!fsReady_) {
        return false;
    }
    File f = LittleFS.open(kMapPath, "w");
    if (!f) {
        return false;
    }
    const std::string json = map.toJson();
    const size_t written = f.write(reinterpret_cast<const uint8_t*>(json.data()), json.size());
    f.close();
    if (written == json.size()) {
        Preferences prefs;
        if (prefs.begin(kPrefsNamespace, false)) {
            prefs.putInt("mapver", map.version);
            prefs.end();
        }
        return true;
    }
    return false;
}

int MapStore::savedMapVersion() {
    Preferences prefs;
    if (!prefs.begin(kPrefsNamespace, true)) {
        return 0;
    }
    const int ver = prefs.getInt("mapver", 0);
    prefs.end();
    return ver;
}

}  // namespace irb
