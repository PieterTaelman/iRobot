import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { FirmwareProgress, FirmwareRelease, FirmwareUpdateRequest } from './firmware.models';

export const firmwarePageEvents = eventGroup({
  source: 'Firmware Update',
  events: {
    updateSubmitted: type<FirmwareUpdateRequest>(),
    /** Robot ID. */
    releaseRequested: type<string>(),
    /** Robot ID. */
    releaseInstallClicked: type<string>(),
    /** The version to stay silent about. */
    releasePostponed: type<string>(),
    resultDismissed: type<void>(),
  },
});

export const firmwareApiEvents = eventGroup({
  source: 'Firmware API',
  events: {
    progressed: type<FirmwareProgress>(),
    releaseLoaded: type<{ robotId: string; release: FirmwareRelease }>(),
  },
});
