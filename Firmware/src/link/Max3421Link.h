#pragma once

#include <cstddef>
#include <cstdint>

#include "OILink.h"

namespace irb {

/// OILink implementation backed by the M5 USB Module v1.2 (MAX3421E over SPI) using TinyUSB CDC-ACM.
class Max3421Link final : public OILink {
public:
    bool begin();

    bool isUsbAttached() const;
    /// Something pulls up a data line, even when it does not answer yet.
    bool isDeviceSeen() const;
    bool isCdcMounted() const;
    uint16_t vendorId() const;
    uint16_t productId() const;

    using OILink::write;
    bool write(const uint8_t* data, size_t len) override;
    int read(uint8_t* buf, size_t max) override;
};

}  // namespace irb
