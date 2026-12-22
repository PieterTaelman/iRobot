// IRobot M5Stack Core2 Firmware (Phases 2-7).
//
// Dual-core FreeRTOS layout:
//   Core 1 (controlTask, ~66 Hz): MAX3421E USB CDC-ACM, Safe mode ONLY (never Full),
//     touch-screen E-STOP, odometry + IMU gyro heading fusion, 300 ms
//     manual drive deadman, map recorder/eraser, lane mission runner with 60 mm no-go
//     lookahead & max 12 bumps, 320x240 display.
//   Core 0 (networkTask): Wi-Fi STA + mDNS (or IRobot-setup AP), DirectServer (wss:// or ws://
//     single controller), ServerLink (ws://<beelink>:5180/ws/robot), 10 Hz telemetry fanout.

#include <Arduino.h>
#include <M5Unified.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/semphr.h>

#include <algorithm>
#include <string>
#include <vector>

#include "Banner.h"
#include "Drive.h"
#include "EStop.h"
#include "MapData.h"
#include "Mission.h"
#include "OILink.h"
#include "OIStream.h"
#include "Odometry.h"
#include "Planner.h"
#include "Protocol.h"
#include "Recorder.h"
#include "Sensors.h"
#include "link/Max3421Link.h"
#include "net/DirectServer.h"
#include "net/ServerLink.h"
#include "net/WifiSetup.h"
#include "store/MapStore.h"
#include "ui/Core2Ui.h"

namespace {

constexpr const char* kFirmwareVersion = "0.7.0";
constexpr uint32_t kStreamWatchdogMs = 3000;
constexpr uint32_t kSensorTimeoutMs = 300;
constexpr uint32_t kManualDeadmanMs = 300;
constexpr uint32_t kTelemetryIntervalMs = 100;  // 10 Hz

constexpr uint32_t kDriveTestTimeoutMs = 10000;
constexpr int kDriveTestSpeedMmPerSec = 150;
constexpr double kDriveTestTargetMm = 1000.0;

// OI song opcodes used for the beep test.
constexpr uint8_t kOiSongDefine = 140;
constexpr uint8_t kOiSongPlay = 141;

enum class ControlMode : uint8_t { Idle, Manual, Mapping, Mission, DriveTest };

irb::Max3421Link g_link;
irb::Core2Ui g_ui;
irb::MapStore g_store;
irb::DeviceConfig g_cfg;
irb::WifiSetup g_wifi;
irb::DirectServer g_direct;
irb::ServerLink g_server;

OIStreamParser g_parser;
BannerInfo g_banner;
Odometry g_odo;
MapData g_map;
MapRecorder g_recorder;
Mission g_mission;
PlanParams g_planParams;

SemaphoreHandle_t g_stateMutex = nullptr;
QueueHandle_t g_inboundQueue = nullptr;
QueueHandle_t g_outboundQueue = nullptr;

struct RawMsg {
    char* text;
};

bool g_usbReady = false;
bool g_wasCdcMounted = false;
bool g_haveSensors = false;
SensorData g_sensors{};
uint32_t g_lastFrameMs = 0;
uint32_t g_lastStreamStartMs = 0;
uint32_t g_fpsWindowStartMs = 0;
uint32_t g_fpsWindowFrames = 0;
float g_fps = 0.0f;

ControlMode g_mode = ControlMode::Idle;
EStopLatch g_estop;
uint32_t g_driveTestStartMs = 0;
double g_driveTestStartMm = 0.0;
WheelSpeeds g_manualReq{};
WheelSpeeds g_lastSentWheels{};
uint32_t g_lastManualCmdMs = 0;
uint32_t g_lastDriveSendMs = 0;
uint32_t g_lastImuMs = 0;
uint32_t g_lastTeleMs = 0;
std::string g_activeRunId;
std::vector<Point> g_runTrail;
double g_runDistanceMm = 0.0;
Point g_lastTrailPt{};
size_t g_lastRecSentCount = 0;
std::string g_status = "Booting...";

void enqueueOutbound(const std::string& json) {
    if (!g_outboundQueue) return;
    char* copy = strdup(json.c_str());
    if (!copy) return;
    RawMsg msg{copy};
    if (xQueueSend(g_outboundQueue, &msg, 0) != pdTRUE) {
        free(copy);
    }
}

void enqueueInbound(const std::string& json) {
    if (!g_inboundQueue) return;
    char* copy = strdup(json.c_str());
    if (!copy) return;
    RawMsg msg{copy};
    if (xQueueSend(g_inboundQueue, &msg, 0) != pdTRUE) {
        free(copy);
    }
}

void setStatus(const std::string& msg) {
    g_status = msg;
    Serial.printf("[app] %s\r\n", msg.c_str());
}

void sendStopPassive(const std::string& reason) {
    g_mode = ControlMode::Idle;
    g_manualReq = {};
    g_lastSentWheels = {};
    if (g_link.isCdcMounted()) {
        uint8_t stopCmd[5];
        driveDirectBytes({}, stopCmd);
        g_link.write(stopCmd, sizeof(stopCmd));
        g_link.write({OI::Motors, 0});
        g_link.write({OI::Start});
    }
    setStatus(reason);
}

void sendWheelsSafe(const WheelSpeeds& w, bool cleaningMotors) {
    if (!g_link.isCdcMounted()) return;
    uint8_t cmd[5];
    driveDirectBytes(w, cmd);
    g_link.write(cmd, sizeof(cmd));
    g_link.write({OI::Motors, static_cast<uint8_t>(cleaningMotors ? 0x07 : 0x00)});
    g_lastSentWheels = w;
}

void startSensorStream() {
    if (!g_link.isCdcMounted()) return;
    g_link.write({OI::Start});
    delay(80);
    g_link.write({OI::Stream, 1, OI::PacketAll});
    g_lastStreamStartMs = millis();
    setStatus("Streaming packet 100");
}

void onSensorFrame(const uint8_t* payload, size_t len) {
    if (len < OI::PacketAllSize + 1 || payload[0] != OI::PacketAll) return;
    SensorData decoded{};
    if (!decodeSensors(payload + 1, OI::PacketAllSize, decoded)) return;
    g_sensors = decoded;
    g_haveSensors = true;
    const uint32_t now = millis();
    g_lastFrameMs = now;

    // Fuse the z-axis gyro when available to reduce wheel slip heading drift. The Core2 IMU sits in the battery
    // bottom: without that bottom (or an M5GO Bottom2) this falls back to wheel odometry.
    float gx = 0, gy = 0, gz = 0;
    if (g_lastImuMs > 0 && M5.Imu.isEnabled() && M5.Imu.getGyro(&gx, &gy, &gz)) {
        const double dt = (now - g_lastImuMs) / 1000.0;
        const double gyroDeltaRad = static_cast<double>(gz) * (kPi / 180.0) * dt;
        g_odo.updateWithGyro(decoded.leftEncoder, decoded.rightEncoder, gyroDeltaRad, 0.80);
    } else {
        g_odo.update(decoded.leftEncoder, decoded.rightEncoder);
    }
    g_lastImuMs = now;
}

// The tests only start from standstill, so they never interrupt a run, a recording or manual driving.
bool canStartTest() {
    if (g_estop.engaged()) {
        setStatus("Test refused: hold C to release stop");
    } else if (g_mode != ControlMode::Idle || g_recorder.active()) {
        setStatus("Test refused: robot is busy");
    } else if (!g_link.isCdcMounted()) {
        setStatus("Test refused: no USB");
    } else {
        return true;
    }
    g_ui.beepError();
    return false;
}

void runBeepTest() {
    g_link.write({OI::Start});
    delay(50);
    g_link.write({OI::Safe});
    delay(50);
    g_link.write({kOiSongDefine, 0, 1, 72, 32});
    g_link.write({kOiSongPlay, 0});
    delay(600);
    g_link.write({OI::Start});  // Back to Passive.
    g_ui.beepOk();
    setStatus("Beep test sent (Safe->Passive)");
}

void startDriveTest() {
    const uint32_t now = millis();
    if (!g_haveSensors || now - g_lastFrameMs > kSensorTimeoutMs) {
        setStatus("Test refused: no sensor data");
        g_ui.beepError();
        return;
    }
    if (!g_link.write({OI::Safe})) {
        setStatus("Test refused: USB write failed");
        g_ui.beepError();
        return;
    }
    g_mode = ControlMode::DriveTest;
    g_driveTestStartMs = now;
    g_driveTestStartMm = g_odo.travelled();
    setStatus("Driving 1.0 m (Safe)...");
    g_ui.beepOk();
}

void stepDriveTest(uint32_t now) {
    std::string stop;
    if (now - g_lastFrameMs > kSensorTimeoutMs) {
        stop = "Drive test stopped: sensor timeout";
    } else if (now - g_driveTestStartMs > 250 && g_sensors.oiMode != 2) {
        // The robot gets 250 ms to report Safe mode.
        stop = "Drive test stopped: left Safe mode";
    } else if (now - g_driveTestStartMs >= kDriveTestTimeoutMs) {
        stop = "Drive test stopped: 10 s timeout";
    }
    if (stop.empty() && g_odo.travelled() - g_driveTestStartMm >= kDriveTestTargetMm) {
        sendStopPassive("Drive test 1.0 m complete");
        g_ui.beepOk();
        return;
    }
    if (stop.empty() && now - g_lastDriveSendMs >= 50) {
        std::string block;
        const WheelSpeeds safe =
            limitDrive({kDriveTestSpeedMmPerSec, kDriveTestSpeedMmPerSec}, g_sensors, DriveLimits{200}, block);
        if (block.empty()) {
            sendWheelsSafe(safe, false);
            g_lastDriveSendMs = now;
        } else {
            stop = "Drive test stopped: " + block;
        }
    }
    if (!stop.empty()) {
        sendStopPassive(stop);
        g_ui.beepError();
    }
}

void handleUiAction(irb::SpikeAction action) {
    if (action == irb::SpikeAction::None) return;

    if (action == irb::SpikeAction::ReleaseEStop) {
        if (g_estop.engaged()) {
            g_estop.release();
            setStatus("Stop released");
            g_ui.beepOk();
        }
        return;
    }

    if (!canStartTest()) return;
    switch (action) {
        case irb::SpikeAction::BeepTest:
            runBeepTest();
            break;
        case irb::SpikeAction::DriveOneMeter:
            startDriveTest();
            break;
        case irb::SpikeAction::SendReset:
            sendStopPassive("Sending OI Reset (7)...");
            g_link.write({OI::PauseStream, 0});
            delay(50);
            g_link.write({OI::Reset});
            break;
        default:
            break;
    }
}

void handleInboundMessage(const std::string& json) {
    proto::InboundMessage msg;
    std::string err;
    if (!proto::parseInbound(json, msg, err)) {
        enqueueOutbound(proto::encodeError(err));
        return;
    }

    if (g_estop.engaged() && EStopLatch::startsMotion(msg.type)) {
        const std::string reason = "Emergency stop is active: release it on the robot";
        if (msg.type == proto::InboundType::RunStart) {
            // The server waits for an answer to run.start.
            enqueueOutbound(proto::encodeRunFinished(msg.runId, true, reason, 0, 0, 0, {}));
        }
        enqueueOutbound(proto::encodeError(reason));
        return;
    }

    switch (msg.type) {
        case proto::InboundType::Drive:
            if (!g_estop.allowDrive({msg.left, msg.right}, millis())) break;
            if (g_mode == ControlMode::Mission) {
                g_mission.abort("Manual override");
            }
            if (!g_recorder.active()) {
                g_mode = ControlMode::Manual;
            }
            g_manualReq = g_recorder.active() ? g_recorder.clampSpeed({msg.left, msg.right})
                                              : WheelSpeeds{msg.left, msg.right};
            g_lastManualCmdMs = millis();
            break;

        case proto::InboundType::Stop:
            if (g_mode == ControlMode::Mission) {
                g_mission.abort("Stopped by user");
                enqueueOutbound(proto::encodeRunFinished(g_activeRunId, true, "Stopped by user", g_runDistanceMm,
                                                         g_mission.bumps(), 0.0, g_runTrail));
                g_activeRunId.clear();
            }
            sendStopPassive("Stopped by command");
            break;

        case proto::InboundType::Dock:
            sendStopPassive("Seek dock");
            if (g_link.isCdcMounted()) {
                g_link.write({OI::SeekDock});
            }
            break;

        case proto::InboundType::MapStart:
            g_odo.reset({});
            g_recorder.cancel();
            g_lastRecSentCount = 0;
            g_mode = ControlMode::Mapping;
            setStatus("Mapping started (pose=dock)");
            break;

        case proto::InboundType::RecStart:
            if (msg.recKind != RecordKind::None) {
                g_recorder.start(msg.recKind, g_odo.pose());
                g_lastRecSentCount = 0;
                g_mode = ControlMode::Mapping;
                setStatus(std::string("Recording ") + recordKindName(msg.recKind));
            }
            break;

        case proto::InboundType::RecErase:
            // Erasing drives the robot backwards.
            g_recorder.setErasing(msg.eraseOn && !g_estop.engaged());
            break;

        case proto::InboundType::RecDone: {
            const RecordKind finishedKind = g_recorder.kind();
            std::vector<Point> poly;
            if (g_recorder.finish(g_map, poly, err)) {
                enqueueOutbound(proto::encodeRecClosed(finishedKind, poly));
                setStatus("Recording closed");
            } else {
                enqueueOutbound(proto::encodeError(err));
            }
            g_lastRecSentCount = 0;
            break;
        }

        case proto::InboundType::RecCancel:
            g_recorder.cancel();
            g_lastRecSentCount = 0;
            setStatus("Recording cancelled");
            break;

        case proto::InboundType::MapSync:
            if (msg.hasMap) {
                xSemaphoreTake(g_stateMutex, portMAX_DELAY);
                g_map = msg.syncedMap;
                xSemaphoreGive(g_stateMutex);
                g_store.saveMap(msg.syncedMap);
                setStatus("Map synced v" + std::to_string(msg.syncedMap.version));
            }
            break;

        case proto::InboundType::RunStart: {
            std::vector<int> zoneIds;
            for (const auto& extId : msg.areaIds) {
                if (const Zone* z = g_map.findByExternalId(extId)) {
                    zoneIds.push_back(z->id);
                }
            }
            if (zoneIds.empty()) {
                for (const Zone& z : g_map.zones) {
                    if (z.type == ZoneType::Clean && z.cleanByDefault) zoneIds.push_back(z.id);
                }
            }

            Plan plan = planCoverage(g_map, zoneIds, {-350, 0}, {-400, 0}, g_planParams);
            if (!plan.error.empty()) {
                enqueueOutbound(proto::encodeRunFinished(msg.runId, true, plan.error, 0, 0, 0, {}));
                enqueueOutbound(proto::encodeEvent("error", plan.error));
                break;
            }

            g_activeRunId = msg.runId;
            g_runTrail.clear();
            g_runDistanceMm = 0;
            g_lastTrailPt = g_odo.pose().x != 0 ? Point{g_odo.pose().x, g_odo.pose().y} : Point{0, 0};
            g_mission.start(plan.path, g_odo.pose(), true, msg.cleaningMotors,
                            [](Point p) { return touchesNoGo(g_map, p, g_planParams); });
            g_mode = ControlMode::Mission;
            if (g_link.isCdcMounted()) {
                g_link.write({OI::Safe});
            }
            enqueueOutbound(proto::encodeRunStatus(g_activeRunId, "running"));
            setStatus("Cleaning run started");
            break;
        }

        case proto::InboundType::RunStop:
            if (g_mode == ControlMode::Mission) {
                g_mission.abort("Stopped by server");
                enqueueOutbound(proto::encodeRunFinished(g_activeRunId, true, "Stopped by server", g_runDistanceMm,
                                                         g_mission.bumps(), 0.0, g_runTrail));
                g_activeRunId.clear();
                sendStopPassive("Run stopped");
            }
            break;

        default:
            break;
    }
}

void publishTelemetry() {
    proto::TelemetryMessage t;
    t.pose = g_odo.pose();
    t.leftWheel = g_lastSentWheels.left;
    t.rightWheel = g_lastSentWheels.right;
    t.batteryPercent = g_sensors.capacity > 0
                           ? std::min(100, static_cast<int>(100L * g_sensors.charge / g_sensors.capacity))
                           : 0;
    t.oiMode = g_sensors.oiMode == 2 ? "safe" : (g_sensors.oiMode == 1 ? "passive" : "off");
    t.bump = g_sensors.bumpsWheeldrops & 0x03;
    t.wheelDrop = (g_sensors.bumpsWheeldrops >> 2) & 0x03;
    t.cliff = (g_sensors.cliffLeft ? 1 : 0) | (g_sensors.cliffFrontLeft ? 2 : 0) |
              (g_sensors.cliffFrontRight ? 4 : 0) | (g_sensors.cliffRight ? 8 : 0);
    if (g_mode == ControlMode::Mission && !g_activeRunId.empty()) {
        t.runActive = true;
        t.runId = g_activeRunId;
        t.runState = missionStateName(g_mission.state());
        t.runIndex = g_mission.index();
        t.runTotal = g_mission.size();
        t.runBumps = g_mission.bumps();
        t.runDistanceMm = g_runDistanceMm;
        t.runCoveragePercent = g_mission.size() > 0 ? (100.0 * g_mission.index() / g_mission.size()) : 0.0;
    }
    if (g_recorder.active()) {
        t.recKind = g_recorder.kind();
        t.recCount = g_recorder.count();
        t.recClosable = g_recorder.closable(g_map, g_odo.pose());
    }
    enqueueOutbound(proto::encodeTelemetry(t));
}

void networkTask(void*) {
    g_wifi.begin(g_store, g_cfg);

    g_direct.begin(g_cfg.tlsCertPem, g_cfg.tlsKeyPem, g_cfg.pairingToken,
                   [](const std::string& json) { enqueueInbound(json); });

    g_server.begin(
        g_cfg.serverHost, g_cfg.serverPort, g_cfg.robotId, g_cfg.apiKey, kFirmwareVersion,
        []() {
            xSemaphoreTake(g_stateMutex, portMAX_DELAY);
            const int v = g_map.version;
            xSemaphoreGive(g_stateMutex);
            return v;
        },
        [](const std::string& json) { enqueueInbound(json); });

    RawMsg out{};
    for (;;) {
        g_wifi.loop();
        g_server.loop();

        while (xQueueReceive(g_outboundQueue, &out, 0) == pdTRUE) {
            if (out.text) {
                const std::string payload(out.text);
                free(out.text);
                g_direct.sendText(payload);
                g_server.sendText(payload);
            }
        }
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}

}  // namespace

void setup() {
    Serial.begin(115200);
    g_ui.begin();
    g_store.begin();
    g_store.loadConfig(g_cfg);

    std::string mapErr;
    if (g_store.loadMap(g_map, mapErr)) {
        setStatus("Loaded saved map v" + std::to_string(g_map.version));
    }

    g_stateMutex = xSemaphoreCreateMutex();
    g_inboundQueue = xQueueCreate(16, sizeof(RawMsg));
    g_outboundQueue = xQueueCreate(24, sizeof(RawMsg));

    g_parser.onFrame(onSensorFrame);
    g_parser.onLine([](const std::string& line) {
        g_banner.addLine(line);
        Serial.printf("[robot] %s\r\n", line.c_str());
    });

    g_usbReady = g_link.begin();
    if (!g_usbReady) {
        setStatus("MAX3421E init failed");
        g_ui.beepError();
    }

    xTaskCreatePinnedToCore(networkTask, "net", 10240, nullptr, 1, nullptr, 0);
    g_fpsWindowStartMs = millis();
}

void loop() {
    uint32_t now = millis();

    // 1. On-device emergency stop always wins immediately.
    bool estop = false;
    irb::SpikeAction action = irb::SpikeAction::None;
    g_ui.pollButtons(estop, action);
    if (estop) {
        g_estop.engage();
        g_recorder.setErasing(false);
        if (g_mode == ControlMode::Mission && !g_activeRunId.empty()) {
            enqueueOutbound(proto::encodeRunFinished(g_activeRunId, true, "E-STOP (on device)", g_runDistanceMm,
                                                     g_mission.bumps(), 0.0, g_runTrail));
            g_activeRunId.clear();
        }
        sendStopPassive("E-STOP (on device)");
        enqueueOutbound(proto::encodeEvent("error", "Emergency stop on the robot"));
        g_ui.beepError();
    } else {
        handleUiAction(action);
    }

    // 2. Drain inbound commands from DirectServer / ServerLink.
    RawMsg in{};
    while (xQueueReceive(g_inboundQueue, &in, 0) == pdTRUE) {
        if (in.text) {
            const std::string json(in.text);
            free(in.text);
            handleInboundMessage(json);
        }
    }

    // 3. Pump Roomba USB CDC-ACM stream.
    const bool cdcNow = g_link.isCdcMounted();
    if (cdcNow && !g_wasCdcMounted) {
        g_parser.reset();
        g_haveSensors = false;
        g_odo.reset();
        delay(200);
        startSensorStream();
    } else if (!cdcNow && g_wasCdcMounted) {
        sendStopPassive("USB disconnected");
        g_haveSensors = false;
    }
    g_wasCdcMounted = cdcNow;

    if (cdcNow) {
        uint8_t buf[256];
        const int n = g_link.read(buf, sizeof(buf));
        if (n > 0) g_parser.feed(buf, static_cast<size_t>(n));
        // Read the clock again: a frame that just arrived is newer than `now`, and `now - lastFrame` on unsigned
        // numbers would then wrap around and look like a timeout.
        now = millis();
        if (now - std::max(g_lastFrameMs, g_lastStreamStartMs) > kStreamWatchdogMs) {
            startSensorStream();
        }
    }

    now = millis();  // Commands handled above are newer than the first reading (see step 3).

    // 4. Control step (~20 Hz command send, 300 ms deadman & sensor guard).
    if (g_mode == ControlMode::Manual || g_mode == ControlMode::Mapping) {
        if (g_recorder.erasing()) {
            const WheelSpeeds rev = g_recorder.eraseStep(g_odo.pose());
            if (g_link.isCdcMounted() && now - g_lastDriveSendMs >= 50) {
                g_link.write({OI::Safe});
                sendWheelsSafe(rev, false);
                g_lastDriveSendMs = now;
            }
        } else if (now - g_lastManualCmdMs > kManualDeadmanMs || (g_haveSensors && now - g_lastFrameMs > kSensorTimeoutMs)) {
            if (g_lastSentWheels.left != 0 || g_lastSentWheels.right != 0) {
                sendWheelsSafe({}, false);
            }
        } else if (now - g_lastDriveSendMs >= 50 && g_haveSensors) {
            std::string block;
            DriveLimits lim{g_recorder.active() ? 150 : 300};
            const WheelSpeeds safe = limitDrive(g_manualReq, g_sensors, lim, block);
            g_link.write({OI::Safe});
            sendWheelsSafe(safe, false);
            g_lastDriveSendMs = now;
        }

        if (g_recorder.active() && g_recorder.recordSample(g_odo.pose())) {
            const auto inc = g_recorder.incrementalPoints(g_lastRecSentCount);
            if (!inc.empty()) {
                enqueueOutbound(proto::encodeRecPoints(g_lastRecSentCount, inc));
                g_lastRecSentCount = g_recorder.count();
            }
        }
    } else if (g_mode == ControlMode::DriveTest) {
        stepDriveTest(now);
    } else if (g_mode == ControlMode::Mission && g_haveSensors && now - g_lastDriveSendMs >= 15) {
        const MissionOutput out = g_mission.step(g_odo.pose(), g_sensors);
        sendWheelsSafe(out.wheels, out.cleaningMotors);
        const Point cur{g_odo.pose().x, g_odo.pose().y};
        g_runDistanceMm += dist(g_lastTrailPt, cur);
        if (g_runTrail.empty() || dist(g_runTrail.back(), cur) >= 100.0) {
            g_runTrail.push_back(cur);
        }
        g_lastTrailPt = cur;
        g_lastDriveSendMs = now;

        if (out.seekDock || g_mission.state() == MissionState::Done || g_mission.state() == MissionState::Aborted) {
            const bool aborted = g_mission.state() == MissionState::Aborted;
            const double cov = g_mission.size() > 0 ? (100.0 * g_mission.index() / g_mission.size()) : 0.0;
            enqueueOutbound(proto::encodeRunFinished(g_activeRunId, aborted, g_mission.status(), g_runDistanceMm,
                                                     g_mission.bumps(), cov, g_runTrail));
            g_activeRunId.clear();
            sendStopPassive(aborted ? "Run aborted" : "Run finished");
            if (out.seekDock && g_link.isCdcMounted()) {
                g_link.write({OI::SeekDock});
            }
        }
    }

    // 5. 10 Hz telemetry fanout.
    if (now - g_lastTeleMs >= kTelemetryIntervalMs) {
        g_lastTeleMs = now;
        publishTelemetry();
    }

    // 6. FPS + screen render.
    if (now - g_fpsWindowStartMs >= 1000) {
        const float secs = (now - g_fpsWindowStartMs) / 1000.0f;
        g_fps = (g_parser.frames - g_fpsWindowFrames) / secs;
        g_fpsWindowFrames = g_parser.frames;
        g_fpsWindowStartMs = now;
    }

    irb::UiSnapshot snap{};
    snap.usbReady = g_usbReady;
    snap.usbAttached = g_link.isUsbAttached();
    snap.cdcMounted = cdcNow;
    snap.vid = g_link.vendorId();
    snap.pid = g_link.productId();
    snap.haveSensors = g_haveSensors;
    snap.sensors = g_sensors;
    snap.pose = g_odo.pose();
    snap.travelledMm = g_odo.travelled();
    snap.frames = g_parser.frames;
    snap.checksumErrors = g_parser.checksumErrors;
    snap.fps = g_fps;
    snap.freeHeapBytes = ESP.getFreeHeap();
    snap.minFreeHeapBytes = ESP.getMinFreeHeap();
    snap.wifiProbeOn = g_wifi.isConnected();
    snap.driveTestActive = (g_mode == ControlMode::Mission || g_mode == ControlMode::DriveTest);
    snap.estopEngaged = g_estop.engaged();
    snap.modeLabel = g_server.isConnected() ? "SRV" : (g_direct.hasClient() ? "DIR" : g_wifi.ipAddress());
    snap.lastStatus = g_status;
    g_ui.render(snap);

    delay(5);
}
