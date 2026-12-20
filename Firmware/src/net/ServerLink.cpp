#include "ServerLink.h"

#include <Arduino.h>
#include <WiFi.h>

#include <algorithm>
#include <vector>

#include "Protocol.h"

namespace irb {

void ServerLink::begin(const std::string& host, uint16_t port, const std::string& robotId, const std::string& apiKey,
                       const std::string& fwVersion, VersionCallback getMapVersion, MessageCallback onMessage) {
    host_ = host;
    port_ = port;
    robotId_ = robotId;
    apiKey_ = apiKey;
    fwVersion_ = fwVersion;
    getMapVersion_ = std::move(getMapVersion);
    onMessage_ = std::move(onMessage);
    nextRetryMs_ = 0;
    retryDelayMs_ = 2000;
}

bool ServerLink::connectAndHandshake() {
    if (host_.empty() || apiKey_.empty() || WiFi.status() != WL_CONNECTED) {
        return false;
    }

    if (!client_.connect(host_.c_str(), port_)) {
        return false;
    }

    // Standard RFC6455 HTTP upgrade request (fixed base64 nonce is valid on LAN ws://).
    client_.printf(
        "GET /ws/robot HTTP/1.1\r\n"
        "Host: %s:%u\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
        "Sec-WebSocket-Version: 13\r\n\r\n",
        host_.c_str(), port_);

    const uint32_t start = millis();
    while (!client_.available() && millis() - start < 4000) {
        delay(20);
    }

    std::string headers;
    while (client_.available()) {
        headers.push_back(static_cast<char>(client_.read()));
        if (headers.size() >= 4 && headers.substr(headers.size() - 4) == "\r\n\r\n") break;
    }

    if (headers.find("101") == std::string::npos) {
        client_.stop();
        return false;
    }

    connected_ = true;
    retryDelayMs_ = 2000;
    const int mapVer = getMapVersion_ ? getMapVersion_() : 0;
    sendText(proto::encodeHello(robotId_, apiKey_, fwVersion_, mapVer));
    Serial.printf("[server] Connected to ws://%s:%u/ws/robot\r\n", host_.c_str(), port_);
    return true;
}

bool ServerLink::sendText(const std::string& json) {
    if (!connected_ || !client_.connected()) {
        connected_ = false;
        return false;
    }

    const uint8_t mask[4] = {0x37, 0xFA, 0x21, 0x3D};
    std::vector<uint8_t> header;
    header.push_back(0x81);  // FIN + text opcode

    const size_t len = json.size();
    if (len < 126) {
        header.push_back(static_cast<uint8_t>(0x80 | len));
    } else if (len <= 0xFFFF) {
        header.push_back(0x80 | 126);
        header.push_back(static_cast<uint8_t>((len >> 8) & 0xFF));
        header.push_back(static_cast<uint8_t>(len & 0xFF));
    } else {
        return false;
    }
    header.insert(header.end(), mask, mask + 4);

    if (client_.write(header.data(), header.size()) != header.size()) {
        connected_ = false;
        client_.stop();
        return false;
    }

    std::vector<uint8_t> masked(len);
    for (size_t i = 0; i < len; ++i) {
        masked[i] = static_cast<uint8_t>(json[i]) ^ mask[i & 3];
    }
    const bool ok = client_.write(masked.data(), masked.size()) == masked.size();
    if (!ok) {
        connected_ = false;
        client_.stop();
    }
    return ok;
}

void ServerLink::readIncoming() {
    while (client_.available() >= 2) {
        const int b0 = client_.read();
        const int b1 = client_.read();
        if (b0 < 0 || b1 < 0) return;

        const uint8_t opcode = b0 & 0x0F;
        size_t len = b1 & 0x7F;
        if (len == 126) {
            while (client_.available() < 2) delay(1);
            len = (static_cast<size_t>(client_.read()) << 8) | static_cast<size_t>(client_.read());
        } else if (len == 127) {
            client_.stop();
            connected_ = false;
            return;
        }

        const bool masked = (b1 & 0x80) != 0;
        uint8_t mask[4] = {0};
        if (masked) {
            for (int i = 0; i < 4; ++i) {
                while (!client_.available()) delay(1);
                mask[i] = static_cast<uint8_t>(client_.read());
            }
        }

        std::string payload(len, '\0');
        for (size_t i = 0; i < len; ++i) {
            while (!client_.available()) delay(1);
            const uint8_t byte = static_cast<uint8_t>(client_.read());
            payload[i] = static_cast<char>(masked ? (byte ^ mask[i & 3]) : byte);
        }

        if (opcode == 0x08) {
            connected_ = false;
            client_.stop();
            return;
        }
        if (opcode == 0x01 && onMessage_) {
            onMessage_(payload);
        }
    }
}

void ServerLink::loop() {
    if (!connected_) {
        const uint32_t now = millis();
        if (now >= nextRetryMs_) {
            if (!connectAndHandshake()) {
                nextRetryMs_ = now + retryDelayMs_;
                retryDelayMs_ = std::min<uint32_t>(30000, retryDelayMs_ * 2);
            }
        }
        return;
    }

    if (!client_.connected()) {
        connected_ = false;
        client_.stop();
        return;
    }

    readIncoming();
}

}  // namespace irb
