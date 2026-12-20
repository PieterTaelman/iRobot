#include "DirectServer.h"

#include <Arduino.h>
#include <esp_http_server.h>
#include <esp_https_server.h>

#include <algorithm>
#include <vector>

#include "Protocol.h"

namespace irb {

namespace {
DirectServer* g_instance = nullptr;
constexpr size_t kStackBytes = 8192;  // the firmware update runs in the same task
constexpr const char* kStatusPage =
    "<!doctype html><html><body style='font-family:sans-serif'><h3>IRobot M5Stack Core2</h3>"
    "<p>WebSocket endpoint: <code>/ws</code></p></body></html>";

void addCorsHeaders(httpd_req_t* req) {
    httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
    httpd_resp_set_hdr(req, "Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    httpd_resp_set_hdr(req, "Access-Control-Allow-Headers", "Content-Type, Authorization");
    // Chrome Private Network Access preflight support for https://<tailnet> -> wss://<lan-ip>.
    httpd_resp_set_hdr(req, "Access-Control-Allow-Private-Network", "true");
}

void sendFrame(httpd_handle_t server, int fd, const std::string& text) {
#ifdef CONFIG_HTTPD_WS_SUPPORT
    httpd_ws_frame_t frame{};
    frame.type = HTTPD_WS_TYPE_TEXT;
    frame.payload = reinterpret_cast<uint8_t*>(const_cast<char*>(text.data()));
    frame.len = text.size();
    frame.final = true;
    httpd_ws_send_frame_async(server, fd, &frame);
#else
    (void)server;
    (void)fd;
    (void)text;
#endif
}
}  // namespace

int DirectServer::statusHandler(void* rawReq) {
    auto* req = static_cast<httpd_req_t*>(rawReq);
    addCorsHeaders(req);
    httpd_resp_set_type(req, "text/html");
    return httpd_resp_sendstr(req, kStatusPage);
}

int DirectServer::optionsHandler(void* rawReq) {
    auto* req = static_cast<httpd_req_t*>(rawReq);
    addCorsHeaders(req);
    httpd_resp_set_status(req, "204 No Content");
    return httpd_resp_send(req, nullptr, 0);
}

int DirectServer::wsHandler(void* rawReq) {
#ifdef CONFIG_HTTPD_WS_SUPPORT
    auto* req = static_cast<httpd_req_t*>(rawReq);
    if (!g_instance) return ESP_FAIL;

    const int fd = httpd_req_to_sockfd(req);
    if (req->method == HTTP_GET) {
        addCorsHeaders(req);
        // Only one direct controller allowed at a time (ESP32 TLS RAM budget).
        if (g_instance->activeFd_ >= 0 && g_instance->activeFd_ != fd) {
            sendFrame(req->handle, fd, proto::encodeBusy());
            return ESP_FAIL;
        }
        g_instance->activeFd_ = fd;
        g_instance->authed_ = g_instance->pairingToken_.empty();
        Serial.printf("[direct] WebSocket client connected (fd=%d)\r\n", fd);
        return ESP_OK;
    }

    httpd_ws_frame_t frame{};
    frame.type = HTTPD_WS_TYPE_TEXT;
    esp_err_t ret = httpd_ws_recv_frame(req, &frame, 0);
    if (ret != ESP_OK) return ret;

    if (frame.len == 0) return ESP_OK;
    std::vector<uint8_t> buf(frame.len + 1, 0);
    frame.payload = buf.data();
    ret = httpd_ws_recv_frame(req, &frame, frame.len);
    if (ret != ESP_OK) return ret;

    if (frame.type == HTTPD_WS_TYPE_CLOSE) {
        if (g_instance->activeFd_ == fd) {
            g_instance->activeFd_ = -1;
            g_instance->authed_ = false;
        }
        return ESP_OK;
    }

    const std::string text(reinterpret_cast<const char*>(buf.data()), frame.len);
    proto::InboundMessage parsed;
    std::string err;
    if (!proto::parseInbound(text, parsed, err)) {
        sendFrame(req->handle, fd, proto::encodeError(err));
        return ESP_OK;
    }

    if (parsed.type == proto::InboundType::Hello) {
        if (!g_instance->pairingToken_.empty() && parsed.token != g_instance->pairingToken_) {
            sendFrame(req->handle, fd, proto::encodeError("invalid pairing token"));
            return ESP_FAIL;
        }
        g_instance->authed_ = true;
        return ESP_OK;
    }

    if (!g_instance->authed_) {
        sendFrame(req->handle, fd, proto::encodeError("send hello with pairing token first"));
        return ESP_OK;
    }

    if (g_instance->onMessage_) {
        g_instance->onMessage_(text);
    }
    return ESP_OK;
#else
    (void)rawReq;
    return ESP_ERR_NOT_SUPPORTED;
#endif
}

bool DirectServer::begin(const std::string& certPem, const std::string& keyPem, const std::string& pairingToken,
                         MessageCallback onMessage) {
    g_instance = this;
    pairingToken_ = pairingToken;
    onMessage_ = std::move(onMessage);

    httpd_handle_t handle = nullptr;
    if (!certPem.empty() && !keyPem.empty()) {
        httpd_ssl_config_t conf = HTTPD_SSL_CONFIG_DEFAULT();
        conf.cacert_pem = reinterpret_cast<const uint8_t*>(certPem.c_str());
        conf.cacert_len = certPem.size() + 1;
        conf.prvtkey_pem = reinterpret_cast<const uint8_t*>(keyPem.c_str());
        conf.prvtkey_len = keyPem.size() + 1;
        conf.httpd.max_open_sockets = 2;
        conf.httpd.stack_size = std::max<size_t>(conf.httpd.stack_size, kStackBytes);
        if (httpd_ssl_start(&handle, &conf) == ESP_OK) {
            tlsActive_ = true;
        }
    }

    if (!handle) {
        httpd_config_t conf = HTTPD_DEFAULT_CONFIG();
        conf.max_open_sockets = 2;
        conf.stack_size = kStackBytes;
        if (httpd_start(&handle, &conf) != ESP_OK) {
            return false;
        }
        tlsActive_ = false;
    }

    server_ = handle;

    httpd_uri_t rootUri{};
    rootUri.uri = "/";
    rootUri.method = HTTP_GET;
    rootUri.handler = reinterpret_cast<esp_err_t (*)(httpd_req_t*)>(statusHandler);
    httpd_register_uri_handler(handle, &rootUri);

    httpd_uri_t optUri{};
    optUri.uri = "/ws";
    optUri.method = HTTP_OPTIONS;
    optUri.handler = reinterpret_cast<esp_err_t (*)(httpd_req_t*)>(optionsHandler);
    httpd_register_uri_handler(handle, &optUri);

#ifdef CONFIG_HTTPD_WS_SUPPORT
    httpd_uri_t wsUri{};
    wsUri.uri = "/ws";
    wsUri.method = HTTP_GET;
    wsUri.handler = reinterpret_cast<esp_err_t (*)(httpd_req_t*)>(wsHandler);
    wsUri.is_websocket = true;
    httpd_register_uri_handler(handle, &wsUri);
#endif

    Serial.printf("[direct] Listening (%s)\r\n", tlsActive_ ? "wss://" : "ws://");
    return true;
}

void DirectServer::sendText(const std::string& json) {
    if (!server_ || activeFd_ < 0) return;
#ifdef CONFIG_HTTPD_WS_SUPPORT
    // A client that vanished leaves its socket number behind, and an ordinary page request can get that number.
    if (httpd_ws_get_fd_info(static_cast<httpd_handle_t>(server_), activeFd_) != HTTPD_WS_CLIENT_WEBSOCKET) {
        activeFd_ = -1;
        authed_ = false;
        return;
    }
#endif
    sendFrame(static_cast<httpd_handle_t>(server_), activeFd_, json);
}

}  // namespace irb
