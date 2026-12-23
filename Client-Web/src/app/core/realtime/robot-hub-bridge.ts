import { inject } from '@angular/core';
import { signalStore } from '@ngrx/signals';
import { withEventHandlers } from '@ngrx/signals/events';
import { map } from 'rxjs';
import { RobotHub } from './robot-hub';
import { robotHubEvents } from './robot-hub.events';

/**
 * Turns SignalR pushes from RobotHub into NgRx Events so stores never subscribe directly to the socket.
 */
export const RobotHubBridge = signalStore(
  { providedIn: 'root' },
  withEventHandlers((_, hub = inject(RobotHub)) => ({
    robotChanged$: hub.robotChanged.pipe(map((event) => robotHubEvents.robotChanged(event))),
    robotConnectionChanged$: hub.robotConnectionChanged.pipe(
      map((event) => robotHubEvents.robotConnectionChanged(event)),
    ),
    robotTelemetry$: hub.robotTelemetry.pipe(map((event) => robotHubEvents.robotTelemetry(event))),
    mapChanged$: hub.mapChanged.pipe(map((event) => robotHubEvents.mapChanged(event))),
    runStatusChanged$: hub.runStatusChanged.pipe(map((event) => robotHubEvents.runStatusChanged(event))),
    recordingPoints$: hub.recordingPoints.pipe(map((event) => robotHubEvents.recordingPoints(event))),
    recordingClosed$: hub.recordingClosed.pipe(map((event) => robotHubEvents.recordingClosed(event))),
    robotEvent$: hub.robotEvent.pipe(map((event) => robotHubEvents.robotEvent(event))),
    robotScreen$: hub.robotScreen.pipe(map((event) => robotHubEvents.robotScreen(event))),
  })),
);
