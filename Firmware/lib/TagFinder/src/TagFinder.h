#pragma once
// Recognises the dog's Bluetooth tag and measures its signal. Pure logic, no radio, so it is tested natively.
//
// A Find My tag changes its Bluetooth address all the time, so the address alone does not tell whose tag it is.
// The brand can be read over a short connection. So every new address is asked for its brand once, and after that
// the tag is followed by its address, without connecting again.

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace tag {

/// Services and characteristic seen on the real tag with nRF Connect (2026-12-24).
constexpr const char* kInfoService = "87290102-3C51-43B1-A1A9-11B9DC38478B";
constexpr const char* kBrandCharacteristic = "6AA50002-6352-4D57-A7B4-003A416FBB0B";

/// Kind of Find My message. A tag that is away from its owner's phone sends a longer one.
enum class Frame : uint8_t { None, Short, Long };

/// `data` is the manufacturer data of an advertisement, starting with the company number.
Frame findMyFrame(const uint8_t* data, size_t len);

/// What sends the message. Apple writes this in two bits of the status byte, see AirGuard (github.com/seemoo-lab/AirGuard).
enum class Model : uint8_t { AppleDevice = 0, AirTag = 1, Accessory = 2, AirPods = 3 };

/// Only for data that findMyFrame() accepts. A message without a status byte counts as an accessory, like the dog's tag.
Model findMyModel(const uint8_t* data, size_t len);

/// True for the brand text of the tag, "Fresh 'n Rebel B.V." with zero bytes behind it.
bool isRebelBrand(const std::string& brand);

/// The brand text without zero bytes and without characters that a small screen or JSON cannot show.
std::string readableBrand(const std::string& brand);

enum class Verdict : uint8_t { Unknown, Ours, Other };

/// How reading the brand of one address ended.
enum class CheckResult : uint8_t { Ours, Other, Failed };

/// One tag that was heard, for the list in the app.
struct Nearby {
    uint32_t id = 0;  // made from the address, so it stays the same until the tag changes its address
    Model model = Model::Accessory;
    Verdict verdict = Verdict::Unknown;
    char brand[24] = "";  // empty while the tag did not tell it
    int rssi = 0;         // smoothed, because single measurements jump up and down
    uint32_t lastSeenMs = 0;
};

class Tracker {
public:
    static constexpr size_t kMaxNearby = 10;
    /// Other tags leave the list after this time. Our own tag stays, so the app can tell when it was last heard.
    static constexpr uint32_t kNearbyMs = 30000;
    /// After a longer silence the smoothing starts again, because the tag may have moved.
    static constexpr uint32_t kSmoothMs = 10000;
    static constexpr size_t kMaxKnown = 48;
    /// Weak signals are not asked: connecting would fail often, and they are more likely a tag of the neighbours.
    static constexpr int kMinCheckRssi = -85;
    /// After a failed attempt the wait doubles each time, up to 32 times this. It never stops trying, because away from
    /// its owner's phone a tag can keep the same address for a whole day.
    static constexpr uint32_t kRetryMs = 30000;
    static constexpr uint8_t kMaxDoublings = 5;
    /// A tag that came this much closer (dB) after a failed attempt is tried again after a short wait.
    static constexpr int kCloserDb = 10;
    static constexpr uint32_t kCloserRetryMs = 5000;
    static constexpr uint32_t kForgetMs = 30UL * 60UL * 1000UL;

    /// Call for every Find My advertisement. Returns the verdict on this address so far.
    Verdict seen(uint64_t address, int rssi, uint32_t nowMs, Model model = Model::Accessory);

    /// Starts counting again, but keeps the brands. So a tag has its name at once in the next scan.
    void newScan();

    /// The number the app uses for this address. It fits a signed 32-bit number and is always above 65535, so the app
    /// can tell it from the counters 1, 2, 3 of older firmware.
    static uint32_t idOf(uint64_t address);

    /// Gives the address that must be asked for its brand now, or false when there is none. The strongest accessory goes
    /// first: iPhones and the like never tell a brand, and every attempt stops the scan for a while.
    bool nextToCheck(uint32_t nowMs, uint64_t& address) const;

    /// Call after every attempt to read a brand.
    void checked(uint64_t address, CheckResult result, uint32_t nowMs, const std::string& brand = {});

    /// Fills the list with our own tag first and then the strongest others. Returns how many there are.
    size_t nearby(uint32_t nowMs, std::array<Nearby, kMaxNearby>& out) const;

    /// How many different addresses turned out to be our tag since newScan(). More than one means it was found again after a change.
    uint32_t recognised() const { return recognised_; }

    size_t known() const { return known_.size(); }

private:
    struct Known {
        uint64_t address;
        Verdict verdict;
        int rssi;
        uint8_t attempts;
        uint32_t lastSeenMs;
        uint32_t lastAttemptMs;
        Model model;
        int attemptRssi;
        bool counted;  // our tag, and already part of recognised_
        float smoothRssi;
        std::string brand;
    };

    Known* find(uint64_t address);
    static bool mayAsk(const Known& k, uint32_t nowMs);
    void count(Known& k);
    void makeRoom(uint32_t nowMs);

    std::vector<Known> known_;
    uint32_t recognised_ = 0;
};

/// Counts how often each signal strength was measured in one place.
class SignalStats {
public:
    static constexpr int kWeakest = -110;
    static constexpr int kStrongest = -20;

    void add(int rssi);
    void clear();
    uint32_t count() const { return count_; }

    /// The strength that `percent` of the measurements stay at or below. 0 without measurements.
    int percentile(int percent) const;

private:
    std::array<uint32_t, kStrongest - kWeakest + 1> bins_{};
    uint32_t count_ = 0;
};

/// Where the person says the tag is while measuring.
enum class Place : uint8_t { None, Inside, Outside };

struct PlaceView {
    uint32_t count = 0;
    int middle = 0;
    int low = 0;  // 10 and 90 percent, so one odd measurement does not hide the difference between the places
    int high = 0;
};

/// Everything the screen shows about the tag.
struct View {
    bool running = false;
    bool paused = false;
    const char* problem = nullptr;
    bool haveSignal = false;
    int rssi = 0;
    uint32_t signalMs = 0;
    uint32_t newAddressMs = 0;
    uint32_t recognised = 0;
    uint32_t known = 0;
    uint32_t failedChecks = 0;
    Place place = Place::None;
    PlaceView inside;
    PlaceView outside;
    std::array<Nearby, Tracker::kMaxNearby> nearby;
    size_t nearbyCount = 0;
};

PlaceView summarize(const SignalStats& stats);

}  // namespace tag
