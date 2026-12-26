// IRobot M5Stack Core2 Firmware (Phases 2-7).
//
// Dual-core FreeRTOS layout:
//   Core 1 (controlTask, ~66 Hz): MAX3421E USB CDC-ACM, Safe mode ONLY (never Full),
//     touch-screen E-STOP, odometry + IMU gyro heading fusion, 300 ms
//     manual drive deadman, map recorder/eraser, lane mission runner with 60 mm no-go
//     lookahead & max 12 bumps, 320x240 display.
//   Core 0 (networkTask): Wi-Fi STA + mDNS (or IRobot-setup AP), DirectServer (wss:// or ws://
//     single controller), ServerLink (ws://<nas>:5180/ws/robot), 10 Hz telemetry fanout.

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
#include "HomePosition.h"
#include "MapData.h"
#include "Mission.h"
#include "OILink.h"
#include "OIStream.h"
#include "Odometry.h"
#include "Planner.h"
#include "Protocol.h"
#include "Recorder.h"
#include "Sensors.h"
#include "SleepKeeper.h"
#include "StopSequence.h"
#include "TouchScreen.h"
#include "link/Max3421Link.h"
#include "net/DirectServer.h"
#include "net/ServerLink.h"
#include "net/WifiSetup.h"
#include "net/WifiUpdate.h"
#include "store/MapStore.h"
#include "tag/TagScanner.h"
#include "ui/Core2Ui.h"

namespace {

constexpr const char* kFirmwareVersion = "0.14.1";
constexpr uint32_t kStreamWatchdogMs = 3000;
constexpr uint32_t kSensorTimeoutMs = 300;
constexpr uint32_t kManualDeadmanMs = 300;
constexpr uint32_t kManualEndMs = 10000;  // without drive commands, remote control is over
constexpr uint32_t kRecordingEndMs = 10UL * 60UL * 1000UL;  // long enough to move a chair in the middle of a recording
constexpr uint32_t kTelemetryIntervalMs = 100;  // 10 Hz
constexpr uint32_t kTagIntervalMs = 1000;
constexpr uint32_t kTrialWifiMs = 30000;    // a new version must stay on the Wi-Fi this long
constexpr uint32_t kTrialLimitMs = 180000;  // or the previous version comes back

// OI song opcodes used for the beep test.
constexpr uint8_t kOiSongDefine = 140;
constexpr uint8_t kOiSongPlay = 141;

enum class ControlMode : uint8_t { Idle, Manual, Mapping, Mission };

irb::Max3421Link g_link;
irb::Core2Ui g_ui;
irb::MapStore g_store;
irb::DeviceConfig g_cfg;
irb::WifiSetup g_wifi;
irb::DirectServer g_direct;
irb::ServerLink g_server;
irb::UpdateLock g_update;
irb::TagScanner g_tag;

OIStreamParser g_parser;
BannerInfo g_banner;
Odometry g_odo;
touchui::MotionDetector g_motion;
touchui::StopScreen g_stopScreen;
SleepKeeper g_sleep;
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
bool g_robotSilent = false;
uint32_t g_lastStreamStartMs = 0;
uint32_t g_fpsWindowStartMs = 0;
uint32_t g_fpsWindowFrames = 0;
float g_fps = 0.0f;

ControlMode g_mode = ControlMode::Idle;
EStopLatch g_estop;
StopSequence g_stop;
WheelSpeeds g_manualReq{};
WheelSpeeds g_lastSentWheels{};
uint32_t g_lastManualCmdMs = 0;
uint32_t g_lastDriveSendMs = 0;
uint32_t g_lastImuMs = 0;
uint32_t g_lastTeleMs = 0;
uint32_t g_lastTagMs = 0;
std::string g_activeRunId;
std::vector<Point> g_runTrail;
double g_runDistanceMm = 0.0;
Point g_lastTrailPt{};
size_t g_lastRecSentCount = 0;
std::string g_status = "Starting...";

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
    // Wait when the queue is full: a stop must never be thrown away behind a row of drive commands.
    if (xQueueSend(g_inboundQueue, &msg, pdMS_TO_TICKS(200)) != pdTRUE) {
        free(copy);
    }
}

void setStatus(const std::string& msg) {
    g_status = msg;
    Serial.printf("[app] %s\r\n", msg.c_str());
}

// One stop message and back to Passive, for a robot that already stands still or gets another command right after.
// To stop a robot that may be driving, use stopRobot.
void sendStopPassive(const std::string& reason) {
    g_stop.cancel();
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
    const bool ok = g_link.write(cmd, sizeof(cmd));
    g_link.write({OI::Motors, static_cast<uint8_t>(cleaningMotors ? 0x07 : 0x00)});
    // A stop that did not go out must not count as sent: then the deadman check would not try again.
    if (ok || w.left != 0 || w.right != 0) g_lastSentWheels = w;
}

bool sensorsFresh(uint32_t now) { return g_haveSensors && now - g_lastFrameMs <= kSensorTimeoutMs; }

// Repeats the stop until the wheels stand still. See StopSequence for why one message is not enough.
void stepStop() {
    const uint32_t now = millis();
    // Someone can start the robot with its own buttons while the emergency stop is active.
    if (g_estop.engaged() && !g_stop.active() && sensorsFresh(now) && g_motion.stillMs(now) < 200) g_stop.begin(now);

    StopSequence::Input in;
    in.connected = g_link.isCdcMounted();
    in.freshSensors = sensorsFresh(now);
    in.stillMs = g_motion.stillMs(now);
    switch (g_stop.update(now, in)) {
        case StopSequence::Step::Send: {
            // Safe mode is not allowed on the dock. There the robot already stands still.
            const bool docked = in.freshSensors && g_sensors.chargingSources != 0 &&
                                in.stillMs >= StopSequence::kStillMs;
            uint8_t wheels[5];
            driveDirectBytes({}, wheels);
            bool ok = docked || g_link.write({OI::Safe});
            ok = g_link.write(wheels, sizeof(wheels)) && ok;
            ok = g_link.write({OI::Motors, 0}) && ok;
            g_stop.sent(ok);
            break;
        }
        case StopSequence::Step::Finish:
            g_link.write({OI::Start});
            Serial.println("[stop] robot stands still");
            break;
        case StopSequence::Step::Warn:
            setStatus("Still moving! Lift it or press CLEAN");
            enqueueOutbound(proto::encodeEvent("error", "The robot does not react to the stop"));
            g_ui.beepError();
            break;
        case StopSequence::Step::None: break;
    }
}

void stopRobot(const std::string& reason) {
    g_mode = ControlMode::Idle;
    g_manualReq = {};
    g_lastSentWheels = {};
    g_recorder.setErasing(false);  // erasing drives backwards
    setStatus(reason);
    g_stop.begin(millis());
    stepStop();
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
    if (g_robotSilent) {
        g_robotSilent = false;
        setStatus("The robot answers");
    }
    g_motion.onEncoders(decoded.leftEncoder, decoded.rightEncoder, now);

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

// The screen shows the full-screen stop page while this is true.
bool robotMoving(uint32_t now) {
    if (g_mode == ControlMode::Mission || g_recorder.erasing() ||
        g_lastSentWheels.left != 0 || g_lastSentWheels.right != 0) {
        g_motion.markMoving(now);
    }
    return g_motion.moving(now);
}

const char* activityName() {
    if (g_mode == ControlMode::Mission) return "Cleaning run";
    if (g_recorder.active()) return "Recording the map";
    if (g_mode == ControlMode::Manual) return "Remote control";
    return "Robot is moving";
}

bool updating() { return g_update.state() == irb::UpdateLock::State::Locked; }

// Leaving or closing the recording page in the app does not always end the recording. The robot would then count as busy
// until a restart: it refuses updates and never sleeps.
void dropForgottenRecording(uint32_t now, bool moving, uint32_t limitMs) {
    if (!g_recorder.active() || moving || g_stop.active() || g_recorder.erasing()) return;
    if (now - g_lastManualCmdMs < limitMs) return;
    g_recorder.cancel();
    g_lastRecSentCount = 0;
    sendStopPassive("Recording cancelled");
}

// The update writes flash, which pauses both cores for moments. So the robot must stand still and stay stopped.
void handleUpdateRequest(bool moving) {
    using State = irb::UpdateLock::State;
    if (g_update.state() == State::Requested) {
        // Someone who installs an update is no longer driving, so a short silence is enough here.
        dropForgottenRecording(millis(), moving, kManualEndMs);
        if (moving || g_mode != ControlMode::Idle || g_recorder.active() || g_stop.active()) {
            g_update.change(State::Requested, State::Denied);
        } else if (g_update.change(State::Requested, State::Locked)) {
            sendStopPassive("Updating over Wi-Fi, keep the power on");
        }
    } else if (g_update.change(State::Failed, State::None)) {
        setStatus("Wi-Fi update not installed");
    }
}

// A version that came over Wi-Fi is on trial: without Wi-Fi the next update could not get in either.
void checkTrial(uint32_t now, bool moving) {
    static bool trial = irb::WifiUpdate::onTrial();
    static uint32_t offlineMs = 0;
    if (!trial) return;
    if (!g_wifi.isConnected()) offlineMs = now;
    if (now - offlineMs >= kTrialWifiMs) {
        trial = false;
        irb::WifiUpdate::confirmRunningFirmware();
        Serial.println("[update] New version approved");
    } else if (now >= kTrialLimitMs && !moving && g_mode == ControlMode::Idle) {
        sendStopPassive("Back to the previous version...");
        delay(200);
        ESP.restart();  // the bootloader does not start a version that was never approved twice
    }
}

int batteryPercent() {
    return g_sensors.capacity > 0 ? std::min(100, static_cast<int>(100L * g_sensors.charge / g_sensors.capacity)) : 0;
}

void keepAwakeOrWake(uint32_t now, bool moving) {
    SleepKeeper::Input in;
    in.connected = g_link.isCdcMounted();
    in.silent = g_robotSilent;
    in.busy = g_mode != ControlMode::Idle || g_recorder.active() || g_estop.engaged() || g_stop.active() || updating();
    in.moving = moving;
    in.charging = g_sensors.chargingSources != 0;
    in.batteryPercent = batteryPercent();
    switch (g_sleep.update(now, in)) {
        case SleepKeeper::Step::StayAwake:
            g_link.write({OI::Safe});
            delay(50);
            g_link.write({OI::Start});
            Serial.println("[sleep] kept awake");
            break;
        case SleepKeeper::Step::Wake:
            g_ui.restartUsbPort();
            setStatus("Waking the robot...");
            break;
        case SleepKeeper::Step::None: break;
    }
}

// After driving, go back to Idle and Passive mode. Otherwise the robot counts as busy until someone presses STOP: updates
// and tests are refused, and it stays in Safe mode.
void endManualDriving(uint32_t now, bool moving) {
    if (g_mode != ControlMode::Manual && g_mode != ControlMode::Mapping) return;
    if (moving || g_recorder.active() || now - g_lastManualCmdMs < kManualEndMs) return;
    sendStopPassive("Ready");
}

// The tests only start from standstill, so they never interrupt a run, a recording or manual driving.
bool testsReady() {
    return !updating() && !g_estop.engaged() && !g_stop.active() && g_mode == ControlMode::Idle &&
           !g_recorder.active() && g_link.isCdcMounted();
}

bool canStartTest() {
    if (g_estop.engaged()) {
        setStatus("Test refused: release the stop first");
    } else if (updating()) {
        setStatus("Test refused: update is running");
    } else if (g_mode != ControlMode::Idle || g_recorder.active() || g_stop.active()) {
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

/// Makes the dock where the robot stands now the (0, 0) of the map. The saved maps do not change.
void setHomeHere() {
    const uint32_t now = millis();
    HomeCheck check;
    check.busy = updating() || g_stop.active() || g_recorder.active() || g_mode == ControlMode::Mission;
    check.moving = robotMoving(now);
    check.freshSensors = g_link.isCdcMounted() && g_haveSensors && now - g_lastFrameMs <= kSensorTimeoutMs;
    check.charging = g_sensors.chargingSources != 0;
    if (const char* refusal = homeRefusal(check)) {
        setStatus(refusal);
        g_ui.beepError();
        return;
    }
    g_odo.reset();
    setStatus("Home set: this dock is X 0, Y 0");
    g_ui.beepOk();
}

bool startTagScan() {
    // The open setup network and the update both need the radio and the memory for themselves.
    if (updating() || g_wifi.isApMode()) return false;
    g_tag.start();
    return true;
}

void handleUiAction(touchui::Action action) {
    if (action == touchui::Action::None) return;

    if (action == touchui::Action::Click) {
        g_ui.beepClick();
        return;
    }
    if (action == touchui::Action::ReleaseStop) {
        if (g_estop.engaged()) {
            g_estop.release();
            setStatus("Stop released");
            g_ui.beepOk();
        }
        return;
    }

    if (action == touchui::Action::TagToggle) {
        if (g_tag.running()) {
            g_tag.stop();
        } else if (!startTagScan()) {
            g_ui.beepError();
            return;
        }
        g_ui.beepClick();
        return;
    }

    if (action == touchui::Action::WifiSetup) {
        if (updating()) return;
        // In setup mode the same button restarts without the request, which goes back to the saved Wi-Fi.
        if (!g_wifi.isApMode() && !g_store.requestSetup()) {
            setStatus("Could not open Wi-Fi setup");
            g_ui.beepError();
            return;
        }
        sendStopPassive("Restarting...");
        delay(200);
        ESP.restart();
    }

    if (action == touchui::Action::SetHome) {
        setHomeHere();
        return;
    }

    // For a refused test this sets the reason on the screen.
    if (!canStartTest()) return;
    switch (action) {
        case touchui::Action::BeepTest:
            runBeepTest();
            break;
        case touchui::Action::SendReset:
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

    if ((g_estop.engaged() || updating()) && EStopLatch::startsMotion(msg.type)) {
        const std::string reason = updating() ? "A firmware update is running"
                                              : "Emergency stop is active: release it on the robot";
        if (msg.type == proto::InboundType::RunStart) {
            // The server waits for an answer to run.start.
            enqueueOutbound(proto::encodeRunFinished(msg.runId, true, reason, 0, 0, 0, {}));
        }
        enqueueOutbound(proto::encodeError(reason));
        return;
    }

    if (msg.type != proto::InboundType::MapSync) g_sleep.used(millis());

    switch (msg.type) {
        case proto::InboundType::Drive:
            if (!g_estop.allowDrive({msg.left, msg.right}, millis()) || updating()) break;
            // The app also sends "stand still" when a stick is let go. Only a real move ends a stop.
            if (g_stop.active() && msg.left == 0 && msg.right == 0) break;
            // Closing the remote page sends it as well. That must not take over a robot on its way to the dock.
            if (g_mode == ControlMode::Idle && msg.left == 0 && msg.right == 0) break;
            g_stop.cancel();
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
            g_estop.ignoreHeldDrive();
            stopRobot("Stopped by command");
            break;

        case proto::InboundType::Dock:
            if (g_link.isCdcMounted()) {
                sendStopPassive("Seek dock");
                g_link.write({OI::SeekDock});
                g_motion.markMoving(millis());  // shows the stop before the wheels turn
            } else {
                // Nothing is kept for later: the robot must not drive off when it connects.
                sendStopPassive("Dock refused: robot not connected");
                enqueueOutbound(proto::encodeEvent("error", "Dock refused: robot not connected"));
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
                g_lastManualCmdMs = millis();  // the time without driving counts from here
                g_lastRecSentCount = 0;
                g_mode = ControlMode::Mapping;
                setStatus(std::string("Recording ") + recordKindName(msg.recKind));
            }
            break;

        case proto::InboundType::RecErase:
            // Erasing drives the robot backwards.
            g_recorder.setErasing(msg.eraseOn && !g_estop.engaged() && !updating());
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
            g_stop.cancel();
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
                stopRobot("Run stopped");
            }
            break;

        case proto::InboundType::SleepSet:
            g_sleep.configure(msg.sleep);
            setStatus(g_store.saveSleepSettings(msg.sleep) ? "Sleep settings saved" : "Sleep settings not saved");
            break;

        case proto::InboundType::TagScan:
            // A scan that already runs goes on: starting again would empty the radar for a moment.
            if (!msg.tagScanOn) {
                g_tag.stop();
            } else if (!g_tag.running() && !startTagScan()) {
                enqueueOutbound(proto::encodeError("Bluetooth is not available during an update"));
            }
            g_lastTagMs = millis() - kTagIntervalMs;  // answer at once
            break;

        default:
            break;
    }
}

const char* modelName(tag::Model model) {
    switch (model) {
        case tag::Model::AppleDevice: return "apple";
        case tag::Model::AirTag: return "airtag";
        case tag::Model::AirPods: return "airpods";
        default: return "accessory";
    }
}

// Also sent while Bluetooth is off, so the app can tell "off" from firmware that does not know this message.
void publishTagScan(uint32_t now) {
    const tag::View view = g_tag.view();
    proto::TagScanMessage t;
    t.running = view.running;
    t.paused = view.paused;
    if (view.problem) t.problem = view.problem;
    for (size_t i = 0; view.running && i < view.nearbyCount; ++i) {
        const tag::Nearby& n = view.nearby[i];
        const char* kind = n.brand[0] != '\0' ? "named" : "unknown";
        // The Bluetooth task can hear a tag just after `now` was read.
        const uint32_t age = std::max<int32_t>(0, static_cast<int32_t>(now - n.lastSeenMs));
        t.devices.push_back({n.id, kind, n.brand, n.rssi, age, modelName(n.advert.model),
                             tag::addressText(n.address), n.advert.battery, n.advert.away});
    }
    enqueueOutbound(proto::encodeTagScan(t));
}

void publishTelemetry() {
    proto::TelemetryMessage t;
    t.pose = g_odo.pose();
    t.leftWheel = g_lastSentWheels.left;
    t.rightWheel = g_lastSentWheels.right;
    t.batteryPercent = batteryPercent();
    t.sleep = g_sleep.settings();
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

    // The setup page and the direct server both use port 80. Together, either of them could answer. The setup network
    // is also open to anyone nearby, so nobody may drive the robot over it.
    if (!g_wifi.isApMode()) {
        g_direct.begin(g_cfg.tlsCertPem, g_cfg.tlsKeyPem, g_cfg.pairingToken,
                       [](const std::string& json) { enqueueInbound(json); });
        irb::WifiUpdate::begin(g_direct.handle(), g_update);
    }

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
    irb::TagScanner::releaseUnusedMemory();
    g_ui.begin();
    g_store.begin();
    g_store.loadConfig(g_cfg);
    g_sleep.configure(g_store.loadSleepSettings());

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
        setStatus("USB module not found");
        g_ui.beepError();
    } else {
        setStatus("Waiting for the robot: check cable, wake it");
    }

    xTaskCreatePinnedToCore(networkTask, "net", 10240, nullptr, 1, nullptr, 0);
    g_fpsWindowStartMs = millis();
}

void loop() {
    uint32_t now = millis();

    // 1. On-device emergency stop always wins immediately.
    touchui::Status touchStatus;
    touchStatus.stopped = g_estop.engaged();
    const bool moving = robotMoving(now);
    touchStatus.moving = g_stopScreen.update(moving, sensorsFresh(now), now);
    touchStatus.testsReady = testsReady();
    const touchui::Action action = g_ui.poll(touchStatus);
    if (action == touchui::Action::Stop) {
        g_estop.engage();
        if (g_mode == ControlMode::Mission && !g_activeRunId.empty()) {
            enqueueOutbound(proto::encodeRunFinished(g_activeRunId, true, "E-STOP (on device)", g_runDistanceMm,
                                                     g_mission.bumps(), 0.0, g_runTrail));
            g_activeRunId.clear();
        }
        stopRobot("E-STOP (on device)");
        enqueueOutbound(proto::encodeEvent("error", "Emergency stop on the robot"));
        g_ui.beepError();
    } else {
        handleUiAction(action);
    }
    handleUpdateRequest(moving);
    checkTrial(now, moving);
    dropForgottenRecording(now, moving, kRecordingEndMs);
    endManualDriving(now, moving);
    if (action != touchui::Action::None) g_sleep.used(now);
    keepAwakeOrWake(now, moving);

    // Bluetooth shares the radio with Wi-Fi, so it is silent while the robot does anything.
    g_tag.setPaused(moving || g_stop.active() || g_mode != ControlMode::Idle || g_recorder.active() ||
                    updating());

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
        g_motion.reset();
        delay(200);
        startSensorStream();
    } else if (!cdcNow && g_wasCdcMounted) {
        // A robot that was driving may still drive: the stop goes out as soon as it is connected again.
        if (g_mode != ControlMode::Idle || g_stop.active() || moving) {
            stopRobot("USB disconnected");
        } else {
            sendStopPassive("USB disconnected");
        }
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
            // The robot's USB chip accepts bytes while the robot itself sleeps.
            g_robotSilent = true;
            setStatus("No answer: press CLEAN to wake it");
        }
    }

    now = millis();  // Commands handled above are newer than the first reading (see step 3).

    stepStop();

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
            if (out.seekDock) {
                sendStopPassive("Run finished");
                g_link.write({OI::SeekDock});
            } else {
                stopRobot(aborted ? "Run aborted" : "Run finished");
            }
        }
    }

    // 5. 10 Hz telemetry fanout.
    if (now - g_lastTeleMs >= kTelemetryIntervalMs) {
        g_lastTeleMs = now;
        publishTelemetry();
    }
    if (now - g_lastTagMs >= kTagIntervalMs) {
        g_lastTagMs = now;
        publishTagScan(now);
    }

    // 6. FPS + screen render.
    if (now - g_fpsWindowStartMs >= 1000) {
        const float secs = (now - g_fpsWindowStartMs) / 1000.0f;
        g_fps = (g_parser.frames - g_fpsWindowFrames) / secs;
        g_fpsWindowFrames = g_parser.frames;
        static uint8_t windows = 0;
        if (cdcNow && ++windows % 10 == 0) {
            Serial.printf("[app] %.1f sensor frames/s, %lu checksum errors, battery %d%%, %s, charger %u\r\n",
                          static_cast<double>(g_fps), static_cast<unsigned long>(g_parser.checksumErrors),
                          batteryPercent(), oiModeName(g_sensors.oiMode), g_sensors.chargingSources);
        }
        g_fpsWindowStartMs = now;
    }

    irb::UiSnapshot snap{};
    snap.usbReady = g_usbReady;
    snap.usbAttached = g_link.isUsbAttached();
    snap.usbDeviceSeen = g_link.isDeviceSeen();
    snap.cdcMounted = cdcNow;
    snap.vid = g_link.vendorId();
    snap.pid = g_link.productId();
    snap.haveSensors = g_haveSensors && !g_robotSilent;
    snap.sensors = g_sensors;
    snap.pose = g_odo.pose();
    snap.travelledMm = g_odo.travelled();
    snap.checksumErrors = g_parser.checksumErrors;
    snap.fps = g_fps;
    snap.freeHeapBytes = ESP.getFreeHeap();
    snap.minFreeHeapBytes = ESP.getMinFreeHeap();
    snap.wifiConnected = g_wifi.isConnected();
    snap.wifiSetup = g_wifi.isApMode();
    snap.ipAddress = g_wifi.ipAddress();
    snap.controlledBy = g_server.isConnected() ? "Server" : (g_direct.hasClient() ? "App" : "-");
    snap.activity = activityName();
    snap.lastStatus = g_status;
    snap.firmwareVersion = kFirmwareVersion;
    snap.tags = g_tag.view();
    g_ui.render(snap);
    if (g_server.isConnected() && g_ui.mirror().shouldSend(now)) {
        enqueueOutbound(g_ui.mirror().takeJson(now));
    }

    delay(5);
}
