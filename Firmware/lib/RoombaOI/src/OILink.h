#pragma once
// Byte link to the Roomba's Open Interface. The laptop uses a Win32 COM port;
// the M5Stack will use a USB host CDC-ACM driver. Everything above this
// interface (parser, decoder, web page) is shared.

#include <cstddef>
#include <cstdint>
#include <initializer_list>

class OILink {
public:
    virtual ~OILink() = default;

    // Returns false if the bytes could not be written (link lost).
    virtual bool write(const uint8_t* data, size_t len) = 0;

    // Returns the number of bytes read (0 if nothing arrived within the
    // link's short timeout), or -1 if the link is lost.
    virtual int read(uint8_t* buf, size_t max) = 0;

    bool write(std::initializer_list<uint8_t> bytes) {
        return write(bytes.begin(), bytes.size());
    }
};

// Open Interface opcodes this program is allowed to send.
// Deliberately no Full mode (it disables cliff and wheel-drop protection).
namespace OI {
constexpr uint8_t Reset = 7;
constexpr uint8_t Start = 128;        // -> Passive mode
constexpr uint8_t Safe = 131;         // driving allowed, robot keeps cliff/wheel-drop safety
constexpr uint8_t Motors = 138;       // 138, bits: 0 side brush, 1 vacuum, 2 main brush
constexpr uint8_t MotorsCleaning = 0x07;
constexpr uint8_t SeekDock = 143;     // robot drives to the dock by itself (-> Passive)
constexpr uint8_t DriveDirect = 145;  // 145, right hi, right lo, left hi, left lo (mm/s)
constexpr uint8_t Stream = 148;       // 148, count, packet ids...
constexpr uint8_t PauseStream = 150;  // 150, 0 = stop, 1 = resume
constexpr uint8_t PacketAll = 100;    // group 100: packets 7..58, 80 bytes
constexpr size_t PacketAllSize = 80;
}  // namespace OI
