import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { catchError, distinctUntilChanged, from, ignoreElements, map, merge, of, switchMap, tap } from 'rxjs';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { TagScan } from '../../../core/robot-link/robot-link.models';
import { HeardTag, mergeReport, releaseCounters } from './detected-tags';
import { radarLinkEvents, radarPageEvents } from './radar.events';

interface RadarState {
  robotId: string | null;
  scan: TagScan | null;
  /** Clock time in ms. The robot reports every second, so an old time means that it went silent. */
  receivedAt: number;
  /** Everything that was heard, by robot ID and saved on this phone. Only Reset empties it. */
  detected: Record<string, HeardTag[] | undefined>;
  /** Clock time in ms of the last Reset. The robot goes on reporting what it heard before that. */
  resetAt: number;
  /** The robot did not answer the last tap on Start or Stop yet. */
  switching: boolean;
}

const DETECTED_KEY = 'irb.radar.detected';

const initialState: RadarState = {
  robotId: null,
  scan: null,
  receivedAt: 0,
  detected: {},
  resetAt: 0,
  switching: false,
};

function loadDetected(): RadarState['detected'] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DETECTED_KEY) ?? '{}');
    return saved && typeof saved === 'object' ? (saved as RadarState['detected']) : {};
  } catch {
    return {};
  }
}

export const RadarStore = signalStore(
  { providedIn: 'root' },
  withState(() => ({ ...initialState, detected: loadDetected() })),
  withReducer(
    on(robotLinkEvents.tagScanReceived, ({ payload: { robotId, scan } }, state) => {
      const receivedAt = Date.now();
      const received = { robotId, scan, receivedAt, switching: false };
      if (!scan.running) return received;
      const sameScan = state.robotId === robotId && state.scan?.running === true;
      const known = state.detected[robotId] ?? [];
      const report = scan.devices
        .map(({ ageMs, ...tag }) => ({ ...tag, heardAt: receivedAt - ageMs }))
        .filter((tag) => tag.heardAt > state.resetAt);
      return {
        ...received,
        detected: { ...state.detected, [robotId]: mergeReport(sameScan ? known : releaseCounters(known), report) },
      };
    }),
    on(radarPageEvents.listReset, ({ payload: robotId }, state) => ({
      detected: { ...state.detected, [robotId]: undefined },
      resetAt: Date.now(),
    })),
    on(radarPageEvents.scanSwitched, () => ({ switching: true })),
    on(radarLinkEvents.scanSwitchFailed, () => ({ switching: false })),
  ),
  withEventHandlers((store, events = inject(Events), link = inject(RobotLink), messages = inject(MessageService)) => ({
    // Phones close a web app in the background, and the list should survive that too.
    saveDetected$: merge(events.on(robotLinkEvents.tagScanReceived), events.on(radarPageEvents.listReset)).pipe(
      map(() => store.detected()),
      distinctUntilChanged(),
      tap((detected) => localStorage.setItem(DETECTED_KEY, JSON.stringify(detected))),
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
