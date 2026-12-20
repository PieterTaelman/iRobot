import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { switchMap } from 'rxjs';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { withApiErrors } from '../../../core/state/with-api-errors';
import { CleaningRunDetail, CleaningRunSummary } from './run.models';
import { RunsApi } from './runs-api';
import { runsApiEvents, runsPageEvents } from './runs.events';

interface RunsState {
  runs: CleaningRunSummary[];
  selected: CleaningRunDetail | null;
  loading: boolean;
  starting: boolean;
}

const initialState: RunsState = {
  runs: [],
  selected: null,
  loading: false,
  starting: false,
};

export const RunsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withApiErrors(),
  withReducer(
    on(runsPageEvents.loadRequested, () => ({ loading: true })),
    on(runsApiEvents.loaded, ({ payload }) => ({ runs: payload, loading: false })),
    on(runsPageEvents.detailRequested, () => ({ loading: true })),
    on(runsApiEvents.detailLoaded, ({ payload }) => ({ selected: payload, loading: false, starting: false })),
    on(runsPageEvents.startSubmitted, () => ({ starting: true })),
    on(runsApiEvents.failed, () => ({ loading: false, starting: false })),
  ),
  withEventHandlers((store, events = inject(Events), api = inject(RunsApi)) => ({
    load$: events.on(runsPageEvents.loadRequested).pipe(
      switchMap(() =>
        api.getRuns().pipe(
          store.mapApiResponse({
            failure: 'Loading runs failed',
            next: (page) => runsApiEvents.loaded(page.items),
            error: () => runsApiEvents.failed(),
          }),
        ),
      ),
    ),
    detail$: events.on(runsPageEvents.detailRequested).pipe(
      switchMap(({ payload }) =>
        api.getRun(payload).pipe(
          store.mapApiResponse({
            failure: 'Loading run detail failed',
            next: (run) => runsApiEvents.detailLoaded(run),
            error: () => runsApiEvents.failed(),
          }),
        ),
      ),
    ),
    start$: events.on(runsPageEvents.startSubmitted).pipe(
      switchMap(({ payload }) =>
        api.startRun(payload).pipe(
          store.mapApiResponse({
            failure: 'Starting cleaning run failed',
            next: (run) => runsApiEvents.detailLoaded(run),
            error: () => runsApiEvents.failed(),
          }),
        ),
      ),
    ),
    stop$: events.on(runsPageEvents.stopClicked).pipe(
      switchMap(({ payload }) =>
        api.stopRun(payload).pipe(
          store.mapApiResponse({
            failure: 'Stopping run failed',
            next: (run) => runsApiEvents.detailLoaded(run),
            error: () => runsApiEvents.failed(),
          }),
        ),
      ),
    ),
    refreshOnHub$: events.on(robotHubEvents.runStatusChanged).pipe(
      switchMap(() =>
        api.getRuns().pipe(
          store.mapApiResponse({
            failure: 'Refreshing runs failed',
            next: (page) => runsApiEvents.loaded(page.items),
            error: () => runsApiEvents.failed(),
          }),
        ),
      ),
    ),
  })),
);
