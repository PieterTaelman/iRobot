import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { FirmwareProgress, FirmwareUpdateRequest } from './firmware.models';

export const firmwarePageEvents = eventGroup({
  source: 'Firmware Update',
  events: {
    updateSubmitted: type<FirmwareUpdateRequest>(),
  },
});

export const firmwareApiEvents = eventGroup({
  source: 'Firmware API',
  events: {
    progressed: type<FirmwareProgress>(),
  },
});
