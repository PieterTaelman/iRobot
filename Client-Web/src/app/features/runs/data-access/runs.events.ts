import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { CleaningRunDetail, CleaningRunSummary, StartCleaningRunRequest } from './run.models';

export const runsPageEvents = eventGroup({
  source: 'Runs Page',
  events: {
    loadRequested: type<void>(),
    detailRequested: type<string>(),
    startSubmitted: type<StartCleaningRunRequest>(),
    stopClicked: type<string>(),
  },
});

export const runsApiEvents = eventGroup({
  source: 'Runs API',
  events: {
    loaded: type<CleaningRunSummary[]>(),
    detailLoaded: type<CleaningRunDetail>(),
    failed: type<void>(),
  },
});
