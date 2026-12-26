import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { of, switchMap } from 'rxjs';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { withApiErrors } from '../../../core/state/with-api-errors';
import { MapDetail, MapSummary } from './map.models';
import { MapsApi } from './maps-api';
import { mapsApiEvents, mapsPageEvents } from './maps.events';

interface MapsState {
  maps: MapSummary[];
  selected: MapDetail | null;
  loading: boolean;
  saving: boolean;
}

const initialState: MapsState = {
  maps: [],
  selected: null,
  loading: false,
  saving: false,
};

export const MapsStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withApiErrors(),
  withReducer(
    on(mapsPageEvents.loadRequested, () => ({ loading: true })),
    on(mapsApiEvents.loaded, ({ payload }) => ({ maps: payload, loading: false })),
    on(mapsPageEvents.detailRequested, () => ({ loading: true })),
    on(mapsApiEvents.detailLoaded, ({ payload }) => ({ selected: payload, loading: false, saving: false })),
    on(mapsPageEvents.createSubmitted, () => ({ saving: true })),
    on(mapsPageEvents.addWorkArea, () => ({ saving: true })),
    on(mapsPageEvents.addNoGoZone, () => ({ saving: true })),
    on(mapsPageEvents.addChannel, () => ({ saving: true })),
    on(mapsApiEvents.deleted, ({ payload }, state) => ({
      maps: state.maps.filter((m) => m.id !== payload),
      selected: state.selected?.id === payload ? null : state.selected,
      saving: false,
    })),
    on(mapsApiEvents.failed, () => ({ loading: false, saving: false })),
  ),
  withEventHandlers((store, events = inject(Events), api = inject(MapsApi)) => ({
    load$: events.on(mapsPageEvents.loadRequested).pipe(
      switchMap(({ payload }) =>
        api.getMaps(payload).pipe(
          store.mapApiResponse({
            failure: 'Loading maps failed',
            next: (maps) => mapsApiEvents.loaded(maps),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    detail$: events.on(mapsPageEvents.detailRequested).pipe(
      switchMap(({ payload }) =>
        api.getMap(payload).pipe(
          store.mapApiResponse({
            failure: 'Loading map failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    create$: events.on(mapsPageEvents.createSubmitted).pipe(
      switchMap(({ payload }) =>
        api.createMap(payload.robotId, payload.name).pipe(
          store.mapApiResponse({
            failure: 'Creating map failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    delete$: events.on(mapsPageEvents.deleteClicked).pipe(
      switchMap(({ payload }) =>
        api.deleteMap(payload).pipe(
          store.mapApiResponse({
            failure: 'Deleting map failed',
            next: () => mapsApiEvents.deleted(payload),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    addArea$: events.on(mapsPageEvents.addWorkArea).pipe(
      switchMap(({ payload }) =>
        api.addWorkArea(payload.mapId, payload.req).pipe(
          store.mapApiResponse({
            failure: 'Adding work area failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    delArea$: events.on(mapsPageEvents.deleteWorkArea).pipe(
      switchMap(({ payload }) =>
        api.deleteWorkArea(payload.mapId, payload.areaId).pipe(
          store.mapApiResponse({
            failure: 'Removing work area failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    addNoGo$: events.on(mapsPageEvents.addNoGoZone).pipe(
      switchMap(({ payload }) =>
        api.addNoGoZone(payload.mapId, payload.req).pipe(
          store.mapApiResponse({
            failure: 'Adding no-go zone failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    delNoGo$: events.on(mapsPageEvents.deleteNoGoZone).pipe(
      switchMap(({ payload }) =>
        api.deleteNoGoZone(payload.mapId, payload.zoneId).pipe(
          store.mapApiResponse({
            failure: 'Removing no-go zone failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    addCh$: events.on(mapsPageEvents.addChannel).pipe(
      switchMap(({ payload }) =>
        api.addChannel(payload.mapId, payload.req).pipe(
          store.mapApiResponse({
            failure: 'Adding channel failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    delCh$: events.on(mapsPageEvents.deleteChannel).pipe(
      switchMap(({ payload }) =>
        api.deleteChannel(payload.mapId, payload.channelId).pipe(
          store.mapApiResponse({
            failure: 'Removing channel failed',
            next: (map) => mapsApiEvents.detailLoaded(map),
            error: () => mapsApiEvents.failed(),
          }),
        ),
      ),
    ),
    refreshOnHub$: events.on(robotHubEvents.mapChanged).pipe(
      switchMap(({ payload }) => {
        if (payload.kind === 'Deleted') {
          // Asking the server for a deleted map would only give a "not found" error.
          return of(mapsApiEvents.deleted(payload.mapId));
        }
        if (store.selected()?.id === payload.mapId) {
          return api.getMap(payload.mapId).pipe(
            store.mapApiResponse({
              failure: 'Refreshing map failed',
              next: (map) => mapsApiEvents.detailLoaded(map),
              error: () => mapsApiEvents.failed(),
            }),
          );
        }
        return api.getMaps().pipe(
          store.mapApiResponse({
            failure: 'Refreshing maps failed',
            next: (maps) => mapsApiEvents.loaded(maps),
            error: () => mapsApiEvents.failed(),
          }),
        );
      }),
    ),
  })),
);
