import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { CreateScheduleRequest, Schedule, UpdateScheduleRequest } from './schedule.models';

export const schedulesPageEvents = eventGroup({
  source: 'Schedules Page',
  events: {
    loadRequested: type<string | undefined>(),
    createSubmitted: type<CreateScheduleRequest>(),
    updateSubmitted: type<{ id: string; req: UpdateScheduleRequest }>(),
    deleteClicked: type<string>(),
  },
});

export const schedulesApiEvents = eventGroup({
  source: 'Schedules API',
  events: {
    loaded: type<Schedule[]>(),
    saved: type<Schedule>(),
    deleted: type<string>(),
    failed: type<void>(),
  },
});
