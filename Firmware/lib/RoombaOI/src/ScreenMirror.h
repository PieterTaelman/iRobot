#pragma once
// Keeps a list of what is drawn on the screen, so the web app can show the same picture without sending pixels.
// Pure logic, no I/O, so it is tested natively.

#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

#include "Json.h"

class ScreenMirror {
public:
    enum class Kind : uint8_t { Fill, Outline, TextCenter, TextLeft };

    struct Shape {
        Kind kind = Kind::Fill;
        int x = 0;
        int y = 0;
        int w = 0;  // for text: the drawn width in pixels
        int h = 0;  // for text: the font, 0 small, 1 medium, 2 large
        int radius = 0;
        uint32_t color = 0;
        std::string text;

        bool operator==(const Shape& o) const {
            return kind == o.kind && x == o.x && y == o.y && w == o.w && h == o.h && radius == o.radius &&
                   color == o.color && text == o.text;
        }
    };

    /// Starts a new page.
    void clear(uint32_t background) {
        background_ = background;
        items_.clear();
        changed_ = true;
    }

    /// Adds a shape, or replaces the shape with the same key at its place in the drawing order.
    /// Returns false when that shape was already there.
    bool set(uint8_t key, const Shape& shape) {
        for (Item& item : items_) {
            if (item.key == key) {
                if (item.shape == shape) return false;
                item.shape = shape;
                changed_ = true;
                return true;
            }
        }
        items_.push_back({key, shape});
        changed_ = true;
        return true;
    }

    /// True when the picture must be sent: soon after a change, and now and then for viewers that joined later.
    bool shouldSend(uint32_t nowMs) const {
        const uint32_t age = nowMs - lastSentMs_;
        return (changed_ && age >= kMinIntervalMs) || age >= kRefreshMs;
    }

    std::string takeJson(uint32_t nowMs) {
        lastSentMs_ = nowMs;
        changed_ = false;
        std::string out = "{\"t\":\"screen\",\"w\":320,\"h\":240,\"bg\":\"" + hex(background_) + "\",\"items\":[";
        bool first = true;
        for (const Item& item : items_) {
            const Shape& s = item.shape;
            const bool text = s.kind == Kind::TextCenter || s.kind == Kind::TextLeft;
            if (text ? s.text.empty() : (s.w <= 0 || s.h <= 0)) continue;
            if (!first) out += ",";
            first = false;
            static const char* const kNames[] = {"fill", "outline", "center", "left"};
            char head[128];
            std::snprintf(head, sizeof head, "{\"k\":\"%s\",\"x\":%d,\"y\":%d,\"w\":%d,\"%s\":%d,\"c\":\"%s\"",
                          kNames[static_cast<int>(s.kind)], s.x, s.y, s.w, text ? "font" : "h", s.h,
                          hex(s.color).c_str());
            out += head;
            if (text) {
                out += ",\"text\":" + jsonEscape(s.text);
            } else if (s.radius > 0) {
                out += ",\"r\":" + std::to_string(s.radius);
            }
            out += "}";
        }
        return out + "]}";
    }

private:
    static constexpr uint32_t kMinIntervalMs = 500;
    static constexpr uint32_t kRefreshMs = 5000;

    struct Item {
        uint8_t key;
        Shape shape;
    };

    static std::string hex(uint32_t color) {
        char buf[8];
        std::snprintf(buf, sizeof buf, "#%06x", static_cast<unsigned>(color & 0xFFFFFFu));
        return buf;
    }

    std::vector<Item> items_;
    uint32_t background_ = 0;
    uint32_t lastSentMs_ = 0;
    bool changed_ = false;
};
