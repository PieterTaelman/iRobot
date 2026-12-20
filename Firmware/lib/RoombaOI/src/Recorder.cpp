#include "Recorder.h"

#include <algorithm>

const char* recordKindName(RecordKind k) {
    switch (k) {
        case RecordKind::Boundary: return "boundary";
        case RecordKind::NoGo: return "nogo";
        case RecordKind::Channel: return "channel";
        default: return "none";
    }
}

RecordKind parseRecordKind(const std::string& name) {
    if (name == "boundary") return RecordKind::Boundary;
    if (name == "nogo") return RecordKind::NoGo;
    if (name == "channel") return RecordKind::Channel;
    return RecordKind::None;
}

void MapRecorder::start(RecordKind kind, const Pose& startPose) {
    kind_ = kind;
    erasing_ = false;
    pts_.clear();
    if (kind_ != RecordKind::None) {
        pts_.push_back({startPose.x, startPose.y});
    }
}

void MapRecorder::cancel() {
    kind_ = RecordKind::None;
    erasing_ = false;
    pts_.clear();
}

bool MapRecorder::recordSample(const Pose& pose) {
    if (kind_ == RecordKind::None || erasing_) return false;
    const Point p{pose.x, pose.y};
    if (pts_.empty() || dist(pts_.back(), p) >= p_.sampleStepMm) {
        pts_.push_back(p);
        return true;
    }
    return false;
}

WheelSpeeds MapRecorder::eraseStep(const Pose& pose) {
    if (!erasing_ || pts_.size() <= 1) return {};
    const Point cur{pose.x, pose.y};
    while (pts_.size() > 1 && dist(cur, pts_.back()) <= p_.sampleStepMm) {
        pts_.pop_back();
    }
    if (pts_.size() <= 1) return {};
    return {-p_.eraseReverseSpeedMmPerSec, -p_.eraseReverseSpeedMmPerSec};
}

bool MapRecorder::closable(const MapData& map, const Pose& pose) const {
    if (kind_ == RecordKind::None) return false;
    const Point cur{pose.x, pose.y};
    if (kind_ == RecordKind::Channel) {
        if (pts_.size() < 2) return false;
        bool startNear = false, endNear = false;
        for (const Zone& z : map.zones) {
            if (z.type != ZoneType::Clean) continue;
            if (distToPolygon(z.poly, pts_.front()) <= p_.channelEndRadiusMm) startNear = true;
            if (distToPolygon(z.poly, cur) <= p_.channelEndRadiusMm) endNear = true;
        }
        return startNear && endNear;
    }
    return pts_.size() >= 3 && dist(cur, pts_.front()) <= p_.closeRadiusMm;
}

WheelSpeeds MapRecorder::clampSpeed(WheelSpeeds req) const {
    const int cap = p_.maxRecordSpeedMmPerSec;
    return {
        std::max(-cap, std::min(cap, req.left)),
        std::max(-cap, std::min(cap, req.right)),
    };
}

std::vector<Point> MapRecorder::incrementalPoints(size_t from) const {
    if (from >= pts_.size()) return {};
    return std::vector<Point>(pts_.begin() + static_cast<ptrdiff_t>(from), pts_.end());
}

bool MapRecorder::finish(const MapData& map, std::vector<Point>& out, std::string& error) {
    if (kind_ == RecordKind::None) {
        error = "no recording active";
        return false;
    }

    auto simplified = simplify(pts_, p_.simplifyTolMm);

    if (kind_ == RecordKind::Channel) {
        if (simplified.size() < 2) {
            error = "channel needs at least 2 points";
            return false;
        }
        bool startNear = false, endNear = false;
        for (const Zone& z : map.zones) {
            if (z.type != ZoneType::Clean) continue;
            if (distToPolygon(z.poly, simplified.front()) <= p_.channelEndRadiusMm) startNear = true;
            if (distToPolygon(z.poly, simplified.back()) <= p_.channelEndRadiusMm) endNear = true;
        }
        if (!startNear || !endNear) {
            error = "channel ends must be within 50 cm of a work area";
            return false;
        }
        out = std::move(simplified);
        cancel();
        return true;
    }

    // Closed polygon: remove duplicate closing point if very close to start.
    if (simplified.size() > 3 && dist(simplified.front(), simplified.back()) <= p_.sampleStepMm) {
        simplified.pop_back();
    }
    if (simplified.size() < 3) {
        error = "area needs at least 3 corners";
        return false;
    }
    if (isSelfIntersecting(simplified)) {
        error = "polygon must not cross itself";
        return false;
    }
    if (kind_ == RecordKind::Boundary && polygonAreaMm2(simplified) < p_.minAreaMm2) {
        error = "work area must be at least 0.5 m^2";
        return false;
    }
    if (kind_ == RecordKind::NoGo) {
        bool overlaps = false;
        for (const Zone& z : map.zones) {
            if (z.type == ZoneType::Clean && polygonsOverlap(z.poly, simplified)) {
                overlaps = true;
                break;
            }
        }
        if (!overlaps) {
            error = "no-go zone must lie at least partly inside a work area";
            return false;
        }
    }

    out = std::move(simplified);
    cancel();
    return true;
}
