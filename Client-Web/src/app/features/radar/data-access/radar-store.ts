import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { catchError, from, ignoreElements, of, switchMap } from 'rxjs';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { TagScan } from '../../../core/robot-link/robot-link.models';
import { radarLinkEvents, radarPageEvents } from './radar.events';

interface RadarState {
  robotId: string | null;
  scan: TagScan | null;
  /** Clock time in ms. The robot reports every second, so an old time means that it went silent. */
  receivedAt: number;
  /** The robot did not answer the last tap on Start or Stop yet. */
  switching: boolean;
}

const initialState: RadarState = { robotId: null, scan: null, receivedAt: 0, switching: false };

export const RadarStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withReducer(
    on(robotLinkEvents.tagScanReceived, ({ payload }) => ({
      robotId: payload.robotId,
      scan: payload.scan,
      receivedAt: Date.now(),
      switching: false,
    })),
    on(radarPageEvents.scanSwitched, () => ({ switching: true })),
    on(radarLinkEvents.scanSwitchFailed, () => ({ switching: false })),
  ),
  withEventHandlers((_, events = inject(Events), link = inject(RobotLink), messages = inject(MessageService)) => ({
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
