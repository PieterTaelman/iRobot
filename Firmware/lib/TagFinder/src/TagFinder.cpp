#include "TagFinder.h"

#include <algorithm>

namespace tag {

Frame findMyFrame(const uint8_t* data, size_t len) {
    // 4C 00 is Apple's company number and 12 the Find My message type, followed by the length of the message.
    if (data == nullptr || len < 4 || data[0] != 0x4C || data[1] != 0x00 || data[2] != 0x12) return Frame::None;
    return data[3] >= 0x19 ? Frame::Long : Frame::Short;
}

bool isRebelBrand(const std::string& brand) {
    // The apostrophe in the brand is a special character, so only the plain words are compared.
    return brand.rfind("Fresh", 0) == 0 && brand.find("Rebel") != std::string::npos;
}

Tracker::Known* Tracker::find(uint64_t address) {
    const auto it =
        std::find_if(known_.begin(), known_.end(), [&](const Known& k) { return k.address == address; });
    return it == known_.end() ? nullptr : &*it;
}

uint32_t Tracker::retryWaitMs(uint8_t attempts) {
    return attempts == 0 ? 0 : kRetryMs << std::min<int>(attempts - 1, kMaxDoublings);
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

Verdict Tracker::seen(uint64_t address, int rssi, uint32_t nowMs) {
    if (Known* k = find(address)) {
        k->rssi = rssi;
        k->lastSeenMs = nowMs;
        return k->verdict;
    }
    makeRoom(nowMs);
    known_.push_back({address, Verdict::Unknown, rssi, 0, nowMs, nowMs});
    return Verdict::Unknown;
}

bool Tracker::nextToCheck(uint32_t nowMs, uint64_t& address) const {
    // An address that was not heard for a few seconds is probably gone, and connecting to it only wastes time.
    constexpr uint32_t kFreshMs = 5000;
    const Known* best = nullptr;
    for (const Known& k : known_) {
        if (k.verdict != Verdict::Unknown || k.rssi < kMinCheckRssi) continue;
        if (nowMs - k.lastSeenMs > kFreshMs) continue;
        if (k.attempts > 0 && nowMs - k.lastAttemptMs < retryWaitMs(k.attempts)) continue;
        if (best == nullptr || k.rssi > best->rssi) best = &k;
    }
    if (best == nullptr) return false;
    address = best->address;
    return true;
}

void Tracker::checked(uint64_t address, CheckResult result, uint32_t nowMs) {
    Known* k = find(address);
    if (k == nullptr) return;
    k->lastAttemptMs = nowMs;
    if (k->attempts <= kMaxDoublings) ++k->attempts;
    if (result == CheckResult::Failed) return;
    if (result == CheckResult::Ours && k->verdict != Verdict::Ours) ++recognised_;
    k->verdict = result == CheckResult::Ours ? Verdict::Ours : Verdict::Other;
}

void SignalStats::add(int rssi) {
    ++bins_[static_cast<size_t>(std::clamp(rssi, kWeakest, kStrongest) - kWeakest)];
    ++count_;
}

void SignalStats::clear() {
    bins_.fill(0);
    count_ = 0;
}

int SignalStats::percentile(int percent) const {
    if (count_ == 0) return 0;
    // Rounded up, so that 0 percent still gives the weakest measurement.
    const uint64_t target =
        std::max<uint64_t>(1, (static_cast<uint64_t>(count_) * std::clamp(percent, 0, 100) + 99) / 100);
    uint64_t sum = 0;
    for (size_t i = 0; i < bins_.size(); ++i) {
        sum += bins_[i];
        if (sum >= target) return kWeakest + static_cast<int>(i);
    }
    return kStrongest;
}

PlaceView summarize(const SignalStats& stats) {
    return {stats.count(), stats.percentile(50), stats.percentile(10), stats.percentile(90)};
}

}  // namespace tag
