import { computed, inject } from '@angular/core';
import { signalStore, withComputed, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { EMPTY, catchError, exhaustMap, filter, map, merge, mergeMap, tap } from 'rxjs';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { FirmwareUpdater } from './firmware-updater';
import { firmwareApiEvents, firmwarePageEvents } from './firmware.events';
import { FirmwareRelease, FirmwareStep } from './firmware.models';

interface FirmwareState {
  /** The robot of the current or last update. */
  robotId: string | null;
  step: FirmwareStep;
  error: string | null;
  /** By robot ID. */
  releases: Record<string, FirmwareRelease>;
  /** The version for which "Later" was tapped. A newer one is announced again. */
  postponedVersion: string | null;
}

const POSTPONED_KEY = 'irb.firmware.postponed';

const initialState: FirmwareState = {
  robotId: null,
  step: 'idle',
  error: null,
  releases: {},
  postponedVersion: null,
};

const STEP_TEXTS: Record<FirmwareStep, string> = {
  idle: '',
  sending: 'Sending the new version. Keep the M5Stack powered on.',
  restarting: 'The M5Stack restarts with the new version.',
  trial: 'The new version runs. The M5Stack tests it for 30 seconds.',
  done: 'The new version is installed and works.',
  failed: '',
};

const isRunning = (step: FirmwareStep): boolean => step === 'sending' || step === 'restarting' || step === 'trial';

/** Lives as long as the app, so an update is still followed after leaving the robot page. */
export const FirmwareStore = signalStore(
  { providedIn: 'root' },
  withState(() => ({ ...initialState, postponedVersion: localStorage.getItem(POSTPONED_KEY) })),
  withComputed(({ step }) => ({
    statusText: computed(() => STEP_TEXTS[step()]),
    /** Only one update runs at a time, also with more than one robot. */
    busy: computed(() => isRunning(step())),
  })),
  withReducer(
    on(firmwarePageEvents.updateSubmitted, ({ payload }, state) =>
      isRunning(state.step) ? {} : { robotId: payload.robotId, step: 'sending' as const, error: null },
    ),
    on(firmwarePageEvents.releaseInstallClicked, ({ payload }, state) =>
      isRunning(state.step) ? {} : { robotId: payload, step: 'sending' as const, error: null },
    ),
    on(firmwareApiEvents.progressed, ({ payload }) => ({ step: payload.step, error: payload.error ?? null })),
    on(firmwareApiEvents.releaseLoaded, ({ payload: { robotId, release } }, state) => ({
      releases: { ...state.releases, [robotId]: release },
      // An update that seemed to fail, but the robot now reports the latest version.
      ...(state.step === 'failed' && state.robotId === robotId && release.version && !release.updateAvailable
        ? { step: 'done' as const, error: null }
        : {}),
    })),
    on(firmwarePageEvents.releasePostponed, ({ payload }) => ({ postponedVersion: payload })),
    on(firmwarePageEvents.resultDismissed, (_, state) =>
      isRunning(state.step) ? {} : { step: 'idle' as const, error: null },
    ),
  ),
  withEventHandlers((_, events = inject(Events), updater = inject(FirmwareUpdater)) => ({
    // exhaustMap: a second update may not start while one is running.
    update$: merge(
      events.on(firmwarePageEvents.updateSubmitted).pipe(map(({ payload }) => updater.update(payload))),
      events.on(firmwarePageEvents.releaseInstallClicked).pipe(map(({ payload }) => updater.installRelease(payload))),
    ).pipe(exhaustMap((progress$) => progress$.pipe(map((progress) => firmwareApiEvents.progressed(progress))))),
    // The robot tells its version when it connects, so that is the moment to compare again.
    loadRelease$: merge(
      events.on(firmwarePageEvents.releaseRequested).pipe(map(({ payload }) => payload)),
      events.on(robotHubEvents.robotConnectionChanged).pipe(
        filter(({ payload }) => payload.connected),
        map(({ payload }) => payload.robotId),
      ),
    ).pipe(
      mergeMap((robotId) =>
        updater.getRelease(robotId).pipe(
          map((release) => firmwareApiEvents.releaseLoaded({ robotId, release })),
          // Without an answer there is simply no notice; it is asked again at the next connection.
          catchError(() => EMPTY),
        ),
      ),
    ),
    postpone$: events
      .on(firmwarePageEvents.releasePostponed)
      .pipe(tap(({ payload }) => localStorage.setItem(POSTPONED_KEY, payload))),
  })),
);
