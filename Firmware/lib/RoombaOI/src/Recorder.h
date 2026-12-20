#pragma once
// Navimow-style map recorder: samples driven points every 30 mm (speed capped at 150 mm/s),
// supports hold-to-erase unwinding, close-loop detection (300 mm for boundary/no-go,
// 500 mm from work areas for channels), and Douglas-Peucker simplification (20 mm).

#include <string>
#include <vector>

#include "Drive.h"
#include "Geometry.h"
#include "MapData.h"
#include "Odometry.h"

enum class RecordKind { None, Boundary, NoGo, Channel };

const char* recordKindName(RecordKind k);
RecordKind parseRecordKind(const std::string& name);

struct RecorderParams {
    double sampleStepMm = 30.0;
    double closeRadiusMm = 300.0;
    double channelEndRadiusMm = 500.0;
    double simplifyTolMm = 20.0;
    double minAreaMm2 = 500000.0;  // 0.5 m^2
    int maxRecordSpeedMmPerSec = 150;
    int eraseReverseSpeedMmPerSec = 80;
};

class MapRecorder {
public:
    explicit MapRecorder(RecorderParams p = {}) : p_(p) {}

    void start(RecordKind kind, const Pose& startPose);
    void cancel();
    void setErasing(bool on) { erasing_ = on && kind_ != RecordKind::None; }

    // Records a new sample if moved >= sampleStepMm from the previous sample (when not erasing).
    // Returns true if a point was appended.
    bool recordSample(const Pose& pose);

    // Unwinds recorded points while erasing and returns safe reverse wheel speeds to back along the path.
    WheelSpeeds eraseStep(const Pose& pose);

    // True when Done is allowed for the current recording.
    bool closable(const MapData& map, const Pose& pose) const;

    // Clamps manual drive speed to the recording speed cap.
    WheelSpeeds clampSpeed(WheelSpeeds req) const;

    // Returns newly recorded points starting at index `from`.
    std::vector<Point> incrementalPoints(size_t from) const;

    // Closes, simplifies and validates the recorded geometry.
    // On success, fills `out` and resets the recorder to None.
    bool finish(const MapData& map, std::vector<Point>& out, std::string& error);

    RecordKind kind() const { return kind_; }
    bool active() const { return kind_ != RecordKind::None; }
    bool erasing() const { return erasing_; }
    size_t count() const { return pts_.size(); }
    const std::vector<Point>& points() const { return pts_; }

private:
    RecorderParams p_;
    RecordKind kind_ = RecordKind::None;
    bool erasing_ = false;
    std::vector<Point> pts_;
};
