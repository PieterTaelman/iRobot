#include "TagFinder.h"

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace tag {

Frame findMyFrame(const uint8_t* data, size_t len) {
    // 4C 00 is Apple's company number and 12 the Find My message type, followed by the length of the message.
    if (data == nullptr || len < 4 || data[0] != 0x4C || data[1] != 0x00 || data[2] != 0x12) return Frame::None;
    return data[3] >= 0x19 ? Frame::Long : Frame::Short;
}

Model findMyModel(const uint8_t* data, size_t len) {
    return len < 5 ? Model::Accessory : static_cast<Model>((data[4] >> 4) & 0x03);
}

Advert findMyAdvert(const uint8_t* data, size_t len) {
    const bool hasStatus = len >= 5 && data[3] > 0;
    return {findMyModel(data, len), static_cast<int8_t>(hasStatus ? data[4] >> 6 : -1),
            findMyFrame(data, len) == Frame::Long};
}

std::string addressText(uint64_t address) {
    char text[18];
    std::snprintf(text, sizeof(text), "%02X:%02X:%02X:%02X:%02X:%02X", static_cast<unsigned>(address >> 40 & 0xFF),
                  static_cast<unsigned>(address >> 32 & 0xFF), static_cast<unsigned>(address >> 24 & 0xFF),
                  static_cast<unsigned>(address >> 16 & 0xFF), static_cast<unsigned>(address >> 8 & 0xFF),
                  static_cast<unsigned>(address & 0xFF));
    return text;
}

bool isRebelBrand(const std::string& brand) {
    // The apostrophe in the brand is a special character, so only the plain words are compared.
    return brand.rfind("Fresh", 0) == 0 && brand.find("Rebel") != std::string::npos;
}

std::string readableBrand(const std::string& brand) {
    std::string out;
    for (size_t i = 0; i < brand.size() && brand[i] != '\0'; ++i) {
        if (brand.compare(i, 3, "\xE2\x80\x99") == 0) {  // the curly apostrophe of "Fresh 'n Rebel"
            out += '\'';
            i += 2;
        } else if (brand[i] >= 0x20 && brand[i] < 0x7F) {
            out += brand[i];
        }
    }
    return out.substr(0, sizeof(Nearby::brand) - 1);
}

Tracker::Known* Tracker::find(uint64_t address) {
    const auto it =
        std::find_if(known_.begin(), known_.end(), [&](const Known& k) { return k.address == address; });
    return it == known_.end() ? nullptr : &*it;
}

uint32_t Tracker::idOf(uint64_t address) {
    // Multiplying spreads the address over the high bits, and 31 of them are kept.
    return static_cast<uint32_t>((address * 0x9E3779B97F4A7C15ULL) >> 33) | 0x10000U;
}

bool Tracker::mayAsk(const Known& k, uint32_t nowMs) {
    if (k.attempts == 0) return true;
    const uint32_t waited = nowMs - k.lastAttemptMs;
    if (k.rssi >= k.attemptRssi + kCloserDb && waited >= kCloserRetryMs) return true;
    return waited >= kRetryMs << std::min<int>(k.attempts - 1, kMaxDoublings);
}

void Tracker::count(Known& k) {
    if (k.counted) return;
    k.counted = true;
    ++recognised_;
}

void Tracker::newScan() {
    recognised_ = 0;
    for (Known& k : known_) {
        k.counted = false;
        k.attempts = 0;
    }
}

void Tracker::makeRoom(uint32_t nowMs) {
    known_.erase(std::remove_if(known_.begin(), known_.end(),
                                [&](const Known& k) { return nowMs - k.lastSeenMs > kForgetMs; }),
                 known_.end());
    if (known_.size() < kMaxKnown) return;
    known_.erase(std::max_element(known_.begin(), known_.end(), [&](const Known& a, const Known& b) {
        return nowMs - a.lastSeenMs < nowMs - b.lastSeenMs;
    }));
}

Verdict Tracker::seen(uint64_t address, int rssi, uint32_t nowMs, Advert advert) {
    if (Known* k = find(address)) {
        k->rssi = rssi;
        k->smoothRssi = nowMs - k->lastSeenMs > kSmoothMs ? rssi : k->smoothRssi + 0.3f * (rssi - k->smoothRssi);
        k->lastSeenMs = nowMs;
        k->advert = advert;
        if (k->verdict == Verdict::Ours) count(*k);
        return k->verdict;
    }
    makeRoom(nowMs);
    known_.push_back(
        {address, Verdict::Unknown, rssi, 0, nowMs, nowMs, advert, rssi, false, static_cast<float>(rssi), {}});
    return Verdict::Unknown;
}

bool Tracker::nextToCheck(uint32_t nowMs, uint64_t& address) const {
    // An address that was not heard for a few seconds is probably gone, and connecting to it only wastes time.
    constexpr uint32_t kFreshMs = 5000;
    const Known* best = nullptr;
    for (const Known& k : known_) {
        if (k.verdict != Verdict::Unknown || k.rssi < kMinCheckRssi) continue;
        if (nowMs - k.lastSeenMs > kFreshMs) continue;
        if (!mayAsk(k, nowMs)) continue;
        const bool accessory = k.advert.model == Model::Accessory;
        const bool bestAccessory = best != nullptr && best->advert.model == Model::Accessory;
        if (best == nullptr || (accessory == bestAccessory ? k.rssi > best->rssi : accessory)) best = &k;
    }
    if (best == nullptr) return false;
    address = best->address;
    return true;
}

void Tracker::checked(uint64_t address, CheckResult result, uint32_t nowMs, const std::string& brand) {
    Known* k = find(address);
    if (k == nullptr) return;
    k->lastAttemptMs = nowMs;
    k->attemptRssi = k->rssi;
    if (k->attempts <= kMaxDoublings) ++k->attempts;
    if (result == CheckResult::Failed) return;
    if (result == CheckResult::Ours) count(*k);
    k->verdict = result == CheckResult::Ours ? Verdict::Ours : Verdict::Other;
    k->brand = readableBrand(brand);
}

size_t Tracker::nearby(uint32_t nowMs, std::array<Nearby, kMaxNearby>& out) const {
    const Known* ours = nullptr;
    std::vector<const Known*> list;
    for (const Known& k : known_) {
        if (k.verdict == Verdict::Ours) {
            // The addresses our tag used before are still known. Only the latest one is the tag.
            if (ours == nullptr || nowMs - k.lastSeenMs < nowMs - ours->lastSeenMs) ours = &k;
        } else if (nowMs - k.lastSeenMs <= kNearbyMs) {
            list.push_back(&k);
        }
    }
    std::sort(list.begin(), list.end(), [](const Known* a, const Known* b) { return a->smoothRssi > b->smoothRssi; });
    if (ours != nullptr) list.insert(list.begin(), ours);

    const size_t count = std::min(list.size(), out.size());
    for (size_t i = 0; i < count; ++i) {
        const Known& k = *list[i];
        Nearby& n = out[i];
        n.id = idOf(k.address);
        n.address = k.address;
        n.advert = k.advert;
        n.verdict = k.verdict;
        n.rssi = static_cast<int>(std::lround(k.smoothRssi));
        n.lastSeenMs = k.lastSeenMs;
        n.brand[k.brand.copy(n.brand, sizeof(n.brand) - 1)] = '\0';
    }
    return count;
}

}  // namespace tag
