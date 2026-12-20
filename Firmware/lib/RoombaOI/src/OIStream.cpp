#include "OIStream.h"

namespace {
constexpr uint8_t kHeader = 19;
constexpr size_t kMaxLine = 256;
}  // namespace

void OIStreamParser::feed(const uint8_t* data, size_t len) {
    buf_.insert(buf_.end(), data, data + len);
    process();
}

void OIStreamParser::process() {
    size_t i = 0;
    while (i < buf_.size()) {
        if (buf_[i] != kHeader) {
            textByte(buf_[i++]);
            continue;
        }
        if (buf_.size() - i < 2) break;  // need N
        const size_t n = buf_[i + 1];
        if (n == 0) {
            textByte(buf_[i++]);
            continue;
        }
        if (buf_.size() - i < n + 3) break;  // need the whole frame

        uint8_t sum = 0;
        for (size_t k = 0; k < n + 3; ++k) sum += buf_[i + k];
        if (sum == 0) {
            ++frames;
            if (frameFn_) frameFn_(&buf_[i + 2], n);
            i += n + 3;
        } else {
            // Not a frame (or a damaged one): treat the 19 as data and resync
            // on the next byte.
            ++checksumErrors;
            textByte(buf_[i++]);
        }
    }
    buf_.erase(buf_.begin(), buf_.begin() + static_cast<std::ptrdiff_t>(i));
}

void OIStreamParser::textByte(uint8_t b) {
    if (b == '\n') {
        flushText();
    } else if (b == '\r') {
        // ignore; '\n' ends the line
    } else if (b == '\t' || (b >= 0x20 && b < 0x7f)) {
        line_ += static_cast<char>(b);
        if (line_.size() >= kMaxLine) flushText();
    } else {
        ++junkBytes;
    }
}

void OIStreamParser::flushText() {
    // trim trailing spaces
    while (!line_.empty() && (line_.back() == ' ' || line_.back() == '\t')) line_.pop_back();
    if (!line_.empty() && lineFn_) lineFn_(line_);
    line_.clear();
}

void OIStreamParser::reset() {
    buf_.clear();
    flushText();
}
