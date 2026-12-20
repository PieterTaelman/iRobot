import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { switchMap } from 'rxjs';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { withApiErrors } from '../../../core/state/with-api-errors';
import { Robot, RobotGridQuery } from './robot.models';
import { RobotsApi } from './robots-api';
import { robotsApiEvents, robotsPageEvents } from './robots.events';

interface RobotsState {
  robots: Robot[];
  totalCount: number;
  query: RobotGridQuery;
  selected: Robot | null;
  lastIssuedApiKey: string | null;
  loading: boolean;
  saving: boolean;
}

const initialState: RobotsState = {
  robots: [],
  totalCount: 0,
  query: { page: 1, pageSize: 25, sortBy: 'Name', sortDescending: false },
  selected: null,
  lastIssuedApiKey: null,
  loading: false,
  saving: false,
};

export const RobotsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withApiErrors(),
  withReducer(
    on(robotsPageEvents.loadRequested, ({ payload }) => ({ query: payload, loading: true })),
    on(robotsApiEvents.loaded, ({ payload }) => ({
      robots: payload.items,
      totalCount: payload.totalCount,
      loading: false,
    })),
    on(robotsApiEvents.loadFailed, () => ({ loading: false })),
    on(robotsPageEvents.detailRequested, () => ({ loading: true, lastIssuedApiKey: null })),
    on(robotsApiEvents.detailLoaded, ({ payload }) => ({ selected: payload, loading: false })),
    on(robotsApiEvents.detailLoadFailed, () => ({ selected: null, loading: false })),
    on(robotsPageEvents.registerSubmitted, () => ({ saving: true })),
    on(robotsPageEvents.updateSubmitted, () => ({ saving: true })),
    on(robotsPageEvents.rotateKeyClicked, () => ({ saving: true })),
    on(robotsPageEvents.deleteClicked, () => ({ saving: true })),
    on(robotsApiEvents.registered, ({ payload }) => ({
      selected: payload.robot,
      lastIssuedApiKey: payload.apiKey,
      saving: false,
    })),
    on(robotsApiEvents.updated, ({ payload }) => ({ selected: payload, saving: false })),
    on(robotsApiEvents.apiKeyRotated, ({ payload }) => ({
      selected: payload.robot,
      lastIssuedApiKey: payload.apiKey,
      saving: false,
    })),
    on(robotsApiEvents.deleted, ({ payload }, state) => ({
      robots: state.robots.filter((r) => r.id !== payload),
      selected: state.selected?.id === payload ? null : state.selected,
      saving: false,
    })),
    on(robotsApiEvents.mutationFailed, () => ({ saving: false })),
    on(robotsPageEvents.apiKeyDismissed, () => ({ lastIssuedApiKey: null })),
  ),
  withEventHandlers((store, events = inject(Events), api = inject(RobotsApi)) => ({
    load$: events.on(robotsPageEvents.loadRequested).pipe(
      switchMap(({ payload }) =>
        api.getRobots(payload).pipe(
          store.mapApiResponse({
            failure: 'Loading robots failed',
            next: (page) => robotsApiEvents.loaded(page),
            error: () => robotsApiEvents.loadFailed(),
          }),
        ),
      ),
    ),
    reloadOnHub$: events.on(robotHubEvents.robotChanged).pipe(
      switchMap(() =>
        api.getRobots(store.query()).pipe(
          store.mapApiResponse({
            failure: 'Refreshing robots failed',
            next: (page) => robotsApiEvents.loaded(page),
            error: () => robotsApiEvents.loadFailed(),
          }),
        ),
      ),
    ),
    loadDetail$: events.on(robotsPageEvents.detailRequested).pipe(
      switchMap(({ payload }) =>
        api.getRobot(payload).pipe(
          store.mapApiResponse({
            failure: 'Loading robot failed',
            next: (robot) => robotsApiEvents.detailLoaded(robot),
            error: () => robotsApiEvents.detailLoadFailed(),
          }),
        ),
      ),
    ),
    register$: events.on(robotsPageEvents.registerSubmitted).pipe(
      switchMap(({ payload }) =>
        api.registerRobot(payload).pipe(
          store.mapApiResponse({
            failure: 'Registering robot failed',
            next: (response) => robotsApiEvents.registered(response),
            error: () => robotsApiEvents.mutationFailed(),
          }),
        ),
      ),
    ),
    update$: events.on(robotsPageEvents.updateSubmitted).pipe(
      switchMap(({ payload }) =>
        api.updateRobot(payload.id, payload.request).pipe(
          store.mapApiResponse({
            failure: 'Saving robot failed',
            next: (robot) => robotsApiEvents.updated(robot),
            error: () => robotsApiEvents.mutationFailed(),
          }),
        ),
      ),
    ),
    rotateKey$: events.on(robotsPageEvents.rotateKeyClicked).pipe(
      switchMap(({ payload }) =>
        api.rotateApiKey(payload).pipe(
          store.mapApiResponse({
            failure: 'Rotating API key failed',
            next: (response) => robotsApiEvents.apiKeyRotated(response),
            error: () => robotsApiEvents.mutationFailed(),
          }),
        ),
      ),
    ),
    delete$: events.on(robotsPageEvents.deleteClicked).pipe(
      switchMap(({ payload }) =>
        api.deleteRobot(payload).pipe(
          store.mapApiResponse({
            failure: 'Deleting robot failed',
            next: () => robotsApiEvents.deleted(payload),
            error: () => robotsApiEvents.mutationFailed(),
          }),
        ),
      ),
    ),
  })),
);
