import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { exhaustMap, map } from 'rxjs';
import { FirmwareUpdater } from './firmware-updater';
import { firmwareApiEvents, firmwarePageEvents } from './firmware.events';
import { FirmwareStep } from './firmware.models';

interface FirmwareState {
  /** The robot of the current or last update. */
  robotId: string | null;
  step: FirmwareStep;
  error: string | null;
}

const initialState: FirmwareState = { robotId: null, step: 'idle', error: null };

const isRunning = (step: FirmwareStep): boolean => step === 'sending' || step === 'restarting' || step === 'trial';

/** Lives as long as the app, so an update is still followed after leaving the robot page. */
export const FirmwareStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withReducer(
    on(firmwarePageEvents.updateSubmitted, ({ payload }, state) =>
      isRunning(state.step) ? {} : { robotId: payload.robotId, step: 'sending' as const, error: null },
    ),
    on(firmwareApiEvents.progressed, ({ payload }) => ({ step: payload.step, error: payload.error ?? null })),
  ),
  withEventHandlers((_, events = inject(Events), updater = inject(FirmwareUpdater)) => ({
    // exhaustMap: a second update may not start while one is running.
    update$: events
      .on(firmwarePageEvents.updateSubmitted)
      .pipe(
        exhaustMap(({ payload }) =>
          updater.update(payload).pipe(map((progress) => firmwareApiEvents.progressed(progress))),
        ),
      ),
  })),
);
