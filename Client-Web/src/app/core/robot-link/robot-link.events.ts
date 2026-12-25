import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import {
  LinkMode,
  RecordingClosedEvent,
  RecordingPointsEvent,
  RobotTagScanEvent,
  RobotTelemetry,
} from './robot-link.models';

export const robotLinkEvents = eventGroup({
  source: 'Robot Link',
  events: {
    linkModeChanged: type<LinkMode>(),
    telemetryReceived: type<RobotTelemetry>(),
    recordedPointsReceived: type<RecordingPointsEvent>(),
    recordingClosed: type<RecordingClosedEvent>(),
    tagScanReceived: type<RobotTagScanEvent>(),
  },
});
