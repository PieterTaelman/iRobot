import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { RobotChangedEvent } from '../../features/robots/data-access/robot.models';
import {
  MapChangedEvent,
  RecordingClosedEvent,
  RecordingPointsEvent,
  RobotConnectionEvent,
  RobotLogEvent,
  RobotScreenEvent,
  RobotTelemetryEvent,
  RunStatusChangedEvent,
} from '../robot-link/robot-link.models';

/** Server pushes from /hubs/robot, turned into NgRx Events by RobotHubBridge. */
export const robotHubEvents = eventGroup({
  source: 'Robot Hub',
  events: {
    robotChanged: type<RobotChangedEvent>(),
    robotConnectionChanged: type<RobotConnectionEvent>(),
    robotTelemetry: type<RobotTelemetryEvent>(),
    mapChanged: type<MapChangedEvent>(),
    runStatusChanged: type<RunStatusChangedEvent>(),
    recordingPoints: type<RecordingPointsEvent>(),
    recordingClosed: type<RecordingClosedEvent>(),
    robotEvent: type<RobotLogEvent>(),
    robotScreen: type<RobotScreenEvent>(),
  },
});
