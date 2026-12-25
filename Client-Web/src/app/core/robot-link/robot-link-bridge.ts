import { inject } from '@angular/core';
import { signalStore } from '@ngrx/signals';
import { withEventHandlers } from '@ngrx/signals/events';
import { map } from 'rxjs';
import { RobotLink } from './robot-link';
import { robotLinkEvents } from './robot-link.events';

/** Bridges RobotLink messages into NgRx Events so feature stores stay decoupled from sockets. */
export const RobotLinkBridge = signalStore(
  { providedIn: 'root' },
  withEventHandlers((_, link = inject(RobotLink)) => ({
    mode$: link.modeChanges.pipe(map((m) => robotLinkEvents.linkModeChanged(m))),
    telemetry$: link.telemetry.pipe(map((t) => robotLinkEvents.telemetryReceived(t))),
    recordedPoints$: link.recordedPoints.pipe(map((p) => robotLinkEvents.recordedPointsReceived(p))),
    recordingClosed$: link.recordingClosed.pipe(map((c) => robotLinkEvents.recordingClosed(c))),
    tagScan$: link.tagScans.pipe(map((s) => robotLinkEvents.tagScanReceived(s))),
  })),
);
