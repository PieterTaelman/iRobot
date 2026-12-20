#pragma once
// Splits the byte stream from the Roomba into
//   - sensor stream frames: 19, N, N data bytes, checksum (all bytes sum to 0 mod 256)
//   - text lines (boot banner, debug output) for everything else.
// Feed it bytes in any chunk sizes.

#include <cstddef>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

class OIStreamParser {
public:
    using FrameFn = std::function<void(const uint8_t* payload, size_t len)>;
    using LineFn = std::function<void(const std::string& line)>;

    void onFrame(FrameFn fn) { frameFn_ = std::move(fn); }
    void onLine(LineFn fn) { lineFn_ = std::move(fn); }

    void feed(const uint8_t* data, size_t len);
    void flushText();  // emit a pending partial line
    void reset();      // drop buffered bytes (after reopening the link)

    uint32_t frames = 0;
    uint32_t checksumErrors = 0;
    uint32_t junkBytes = 0;  // non-printable bytes outside frames

private:
    void process();
    void textByte(uint8_t b);

    std::vector<uint8_t> buf_;
    std::string line_;
    FrameFn frameFn_;
    LineFn lineFn_;
};
