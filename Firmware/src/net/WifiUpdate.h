#pragma once

#include <atomic>

namespace irb {

/// Agreement between the update (HTTP task) and the control loop: the robot must stand still and stay stopped.
class UpdateLock {
public:
    enum class State : int { None, Requested, Locked, Denied, Failed };

    State state() const { return state_.load(); }
    void set(State state) { state_.store(state); }
    /// Changes the state only if it is still `from`.
    bool change(State from, State to) { return state_.compare_exchange_strong(from, to); }

private:
    std::atomic<State> state_{State::None};
};

/// Firmware update over Wi-Fi.
///
///   GET  /update  -> {"nonce","partition","confirmed"}
///   POST /update  -> firmware.bin, with X-Sha256 and X-Auth = HMAC-SHA256(password, nonce + sha256) in hex
///
/// The password never goes over the network, a nonce works once, and the image is only started when its hash matches.
/// A new version that does not get back on the Wi-Fi is undone at the next restart (see confirmRunningFirmware).
class WifiUpdate {
public:
    /// `httpServer` is the httpd_handle_t of the direct server.
    static void begin(void* httpServer, UpdateLock& lock);

    /// Call when the firmware has proven to work, so the bootloader keeps it.
    static void confirmRunningFirmware();

    /// True for a new version that is still on trial.
    static bool onTrial();
};

}  // namespace irb
