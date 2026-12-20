#include "WifiSetup.h"

#include <ESPmDNS.h>
#include <WebServer.h>
#include <WiFi.h>

namespace irb {

namespace {
WebServer* g_apServer = nullptr;

const char kSetupHtml[] = R"html(<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IRobot Setup</title></head>
<body style="font-family:sans-serif;max-width:420px;margin:24px auto;padding:0 16px">
<h2>IRobot M5 Setup</h2>
<form method="POST" action="/save">
<p>Wi-Fi SSID<br><input name="ssid" style="width:100%;padding:8px" required></p>
<p>Wi-Fi Password<br><input name="wpass" type="password" style="width:100%;padding:8px"></p>
<p>Server Host (Beelink LAN IP)<br><input name="shost" style="width:100%;padding:8px"></p>
<p>Server Port<br><input name="sport" value="5180" style="width:100%;padding:8px"></p>
<p>Robot ID (GUID)<br><input name="rid" style="width:100%;padding:8px"></p>
<p>Robot API Key<br><input name="akey" style="width:100%;padding:8px"></p>
<p>Direct Pairing Token<br><input name="ptok" style="width:100%;padding:8px"></p>
<p><button type="submit" style="width:100%;padding:12px">Save & Reboot</button></p>
</form></body></html>)html";
}  // namespace

void WifiSetup::begin(MapStore& store, DeviceConfig& cfg) {
    store_ = &store;
    cfg_ = &cfg;

    if (cfg.wifiSsid.empty()) {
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
    g_apServer->on("/", HTTP_GET, []() { g_apServer->send(200, "text/html", kSetupHtml); });
    g_apServer->on("/save", HTTP_POST, [this]() {
        if (store_ && cfg_) {
            cfg_->wifiSsid = g_apServer->arg("ssid").c_str();
            cfg_->wifiPassword = g_apServer->arg("wpass").c_str();
            cfg_->serverHost = g_apServer->arg("shost").c_str();
            cfg_->serverPort = static_cast<uint16_t>(g_apServer->arg("sport").toInt());
            if (cfg_->serverPort == 0) cfg_->serverPort = 5180;
            cfg_->robotId = g_apServer->arg("rid").c_str();
            cfg_->apiKey = g_apServer->arg("akey").c_str();
            cfg_->pairingToken = g_apServer->arg("ptok").c_str();
            store_->saveConfig(*cfg_);
        }
        g_apServer->send(200, "text/html", "<h3>Saved! Rebooting...</h3>");
        delay(600);
        ESP.restart();
    });
    g_apServer->begin();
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
