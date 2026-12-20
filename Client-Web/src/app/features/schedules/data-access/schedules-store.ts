import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { switchMap } from 'rxjs';
import { withApiErrors } from '../../../core/state/with-api-errors';
import { Schedule } from './schedule.models';
import { SchedulesApi } from './schedules-api';
import { schedulesApiEvents, schedulesPageEvents } from './schedules.events';

interface SchedulesState {
  schedules: Schedule[];
  loading: boolean;
  saving: boolean;
}

const initialState: SchedulesState = {
  schedules: [],
  loading: false,
  saving: false,
};

export const SchedulesStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withApiErrors(),
  withReducer(
    on(schedulesPageEvents.loadRequested, () => ({ loading: true })),
    on(schedulesApiEvents.loaded, ({ payload }) => ({ schedules: payload, loading: false })),
    on(schedulesPageEvents.createSubmitted, () => ({ saving: true })),
    on(schedulesPageEvents.updateSubmitted, () => ({ saving: true })),
    on(schedulesApiEvents.saved, ({ payload }, state) => {
      const exists = state.schedules.some((s) => s.id === payload.id);
      return {
        schedules: exists
          ? state.schedules.map((s) => (s.id === payload.id ? payload : s))
          : [...state.schedules, payload],
        saving: false,
      };
    }),
    on(schedulesApiEvents.deleted, ({ payload }, state) => ({
      schedules: state.schedules.filter((s) => s.id !== payload),
      saving: false,
    })),
    on(schedulesApiEvents.failed, () => ({ loading: false, saving: false })),
  ),
  withEventHandlers((store, events = inject(Events), api = inject(SchedulesApi)) => ({
    load$: events.on(schedulesPageEvents.loadRequested).pipe(
      switchMap(({ payload }) =>
        api.getSchedules(payload).pipe(
          store.mapApiResponse({
            failure: 'Loading schedules failed',
            next: (items) => schedulesApiEvents.loaded(items),
            error: () => schedulesApiEvents.failed(),
          }),
        ),
      ),
    ),
    create$: events.on(schedulesPageEvents.createSubmitted).pipe(
      switchMap(({ payload }) =>
        api.createSchedule(payload).pipe(
          store.mapApiResponse({
            failure: 'Creating schedule failed',
            next: (item) => schedulesApiEvents.saved(item),
            error: () => schedulesApiEvents.failed(),
          }),
        ),
      ),
    ),
    update$: events.on(schedulesPageEvents.updateSubmitted).pipe(
      switchMap(({ payload }) =>
        api.updateSchedule(payload.id, payload.req).pipe(
          store.mapApiResponse({
            failure: 'Updating schedule failed',
            next: (item) => schedulesApiEvents.saved(item),
            error: () => schedulesApiEvents.failed(),
          }),
        ),
      ),
    ),
    delete$: events.on(schedulesPageEvents.deleteClicked).pipe(
      switchMap(({ payload }) =>
        api.deleteSchedule(payload).pipe(
          store.mapApiResponse({
            failure: 'Deleting schedule failed',
            next: () => schedulesApiEvents.deleted(payload),
            error: () => schedulesApiEvents.failed(),
          }),
        ),
      ),
    ),
  })),
);
