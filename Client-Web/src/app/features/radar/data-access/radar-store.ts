import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { catchError, from, ignoreElements, of, switchMap, tap } from 'rxjs';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { DetectedTag, TagScan } from '../../../core/robot-link/robot-link.models';
import { radarLinkEvents, radarPageEvents } from './radar.events';

/** What was detected before the scan stopped. */
export interface TagScanResult {
  robotId: string;
  devices: DetectedTag[];
  receivedAt: number;
}

interface RadarState {
  robotId: string | null;
  scan: TagScan | null;
  /** Clock time in ms. The robot reports every second, so an old time means that it went silent. */
  receivedAt: number;
  /** Stays after Stop, because the robot itself forgets the tags then. A new scan replaces it at its first tag. */
  lastResult: TagScanResult | null;
  /** The robot did not answer the last tap on Start or Stop yet. */
  switching: boolean;
}

const LAST_RESULT_KEY = 'irb.radar.lastResult';

const initialState: RadarState = { robotId: null, scan: null, receivedAt: 0, lastResult: null, switching: false };

function loadLastResult(): TagScanResult | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_RESULT_KEY) ?? 'null') as TagScanResult | null;
    return Array.isArray(saved?.devices) ? saved : null;
  } catch {
    return null;
  }
}

export const RadarStore = signalStore(
  { providedIn: 'root' },
  withState(() => ({ ...initialState, lastResult: loadLastResult() })),
  withReducer(
    on(robotLinkEvents.tagScanReceived, ({ payload: { robotId, scan } }) => {
      const receivedAt = Date.now();
      return {
        robotId,
        scan,
        receivedAt,
        switching: false,
        ...(scan.running && scan.devices.length > 0
          ? { lastResult: { robotId, devices: scan.devices, receivedAt } }
          : {}),
      };
    }),
    on(radarPageEvents.scanSwitched, () => ({ switching: true })),
    on(radarLinkEvents.scanSwitchFailed, () => ({ switching: false })),
  ),
  withEventHandlers((store, events = inject(Events), link = inject(RobotLink), messages = inject(MessageService)) => ({
    // Phones close a web app in the background, and the result should survive that too.
    saveLastResult$: events.on(robotLinkEvents.tagScanReceived).pipe(
      tap(({ payload }) => {
        if (payload.scan.running && payload.scan.devices.length > 0) {
          localStorage.setItem(LAST_RESULT_KEY, JSON.stringify(store.lastResult()));
        }
      }),
    ),
    switchScan$: events.on(radarPageEvents.scanSwitched).pipe(
      switchMap(({ payload }) =>
        from(link.sendTagScan(payload)).pipe(
          ignoreElements(),
          catchError(() => {
            messages.add({ severity: 'error', summary: 'The robot did not get the command', life: 4000 });
            return of(radarLinkEvents.scanSwitchFailed());
          }),
        ),
      ),
    ),
  })),
);
