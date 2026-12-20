#include "WifiSetup.h"

#include <ESPmDNS.h>
#include <WebServer.h>
#include <WiFi.h>

#include <string>

namespace irb {

namespace {
WebServer* g_apServer = nullptr;

std::string escapeHtml(const std::string& text) {
    std::string out;
    for (const char c : text) {
        switch (c) {
            case '&': out += "&amp;"; break;
            case '<': out += "&lt;"; break;
            case '>': out += "&gt;"; break;
            case '"': out += "&quot;"; break;
            default: out += c;
        }
    }
    return out;
}

std::string field(const char* label, const char* name, const std::string& value, const char* extra = "") {
    return std::string("<p>") + label + "<br><input name=\"" + name + "\" value=\"" + escapeHtml(value) +
           "\" autocapitalize=\"none\" autocorrect=\"off\" style=\"width:100%;padding:8px\" " + extra + "></p>";
}

/// The setup network is open, so a saved secret is never sent back: the page only tells that there is one.
std::string secretField(const char* label, const char* name, bool saved, const char* type) {
    return field(label, name, "",
                 (std::string("type=\"") + type + "\" placeholder=\"" +
                  (saved ? "Saved - leave empty to keep it" : "Not set") + "\"").c_str());
}

std::string setupPage(const DeviceConfig& cfg) {
    return std::string("<!doctype html><html><head><meta charset=\"utf-8\">"
                       "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                       "<title>IRobot Setup</title></head>"
                       "<body style=\"font-family:sans-serif;max-width:420px;margin:24px auto;padding:0 16px\">"
                       "<h2>IRobot M5 Setup</h2><form method=\"POST\" action=\"/save\">") +
           field("Wi-Fi SSID", "ssid", cfg.wifiSsid, "required") +
           secretField("Wi-Fi Password", "wpass", !cfg.wifiPassword.empty(), "password") +
           field("Server Host (NAS LAN IP)", "shost", cfg.serverHost) +
           field("Server Port", "sport", std::to_string(cfg.serverPort), "inputmode=\"numeric\"") +
           field("Robot ID (GUID)", "rid", cfg.robotId) +
           secretField("Robot API Key", "akey", !cfg.apiKey.empty(), "text") +
           secretField("Direct Pairing Token", "ptok", !cfg.pairingToken.empty(), "text") +
           "<p><button type=\"submit\" style=\"width:100%;padding:12px\">Save & Reboot</button></p>"
           "</form></body></html>";
}
}  // namespace

void WifiSetup::begin(MapStore& store, DeviceConfig& cfg) {
    store_ = &store;
    cfg_ = &cfg;

    if (store.takeSetupRequest() || cfg.wifiSsid.empty()) {
        startSetupAp();
        return;
    }

    WiFi.mode(WIFI_STA);
    WiFi.setHostname("irobot");
    WiFi.begin(cfg.wifiSsid.c_str(), cfg.wifiPassword.c_str());

    const uint32_t start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
        delay(250);
    }

    if (WiFi.status() == WL_CONNECTED) {
        MDNS.begin("irobot");
        MDNS.addService("https", "tcp", 443);
        Serial.printf("[wifi] Connected: %s (irobot.local)\r\n", WiFi.localIP().toString().c_str());
        apMode_ = false;
    } else {
        Serial.println("[wifi] STA connect timed out; starting setup AP IRobot-setup");
        startSetupAp();
    }
}

void WifiSetup::startSetupAp() {
    apMode_ = true;
    WiFi.mode(WIFI_AP);
    WiFi.softAP("IRobot-setup");
    if (!g_apServer) {
        g_apServer = new WebServer(80);
    }
    g_apServer->on("/", HTTP_GET, [this]() {
        g_apServer->sendHeader("Cache-Control", "no-store");
        g_apServer->send(200, "text/html", setupPage(*cfg_).c_str());
    });
    g_apServer->on("/save", HTTP_POST, [this]() {
        if (store_ && cfg_) {
            // An empty secret means "keep the saved one". A new network never keeps the old network's password.
            const std::string ssid = g_apServer->arg("ssid").c_str();
            const std::string password = g_apServer->arg("wpass").c_str();
            if (!password.empty() || ssid != cfg_->wifiSsid) cfg_->wifiPassword = password;
            cfg_->wifiSsid = ssid;
            cfg_->serverHost = g_apServer->arg("shost").c_str();
            cfg_->serverPort = static_cast<uint16_t>(g_apServer->arg("sport").toInt());
            if (cfg_->serverPort == 0) cfg_->serverPort = 5180;
            cfg_->robotId = g_apServer->arg("rid").c_str();
            if (g_apServer->arg("akey").length() > 0) cfg_->apiKey = g_apServer->arg("akey").c_str();
            if (g_apServer->arg("ptok").length() > 0) cfg_->pairingToken = g_apServer->arg("ptok").c_str();
            store_->saveConfig(*cfg_);
        }
        g_apServer->send(200, "text/html", "<h3>Saved! Rebooting...</h3>");
        delay(600);
        ESP.restart();
    });
    g_apServer->begin();
    Serial.println("[wifi] Setup page on http://192.168.4.1 (network IRobot-setup)");
}

void WifiSetup::loop() {
    if (apMode_ && g_apServer) {
        g_apServer->handleClient();
        return;
    }
    if (WiFi.status() != WL_CONNECTED && cfg_ && !cfg_->wifiSsid.empty()) {
        const uint32_t now = millis();
        if (now - lastReconnectAttemptMs_ >= 10000) {
            lastReconnectAttemptMs_ = now;
            WiFi.reconnect();
        }
    }
}

bool WifiSetup::isConnected() const { return !apMode_ && WiFi.status() == WL_CONNECTED; }

std::string WifiSetup::ipAddress() const {
    if (apMode_) return WiFi.softAPIP().toString().c_str();
    if (WiFi.status() == WL_CONNECTED) return WiFi.localIP().toString().c_str();
    return "0.0.0.0";
}

}  // namespace irb
