import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';

export const radarPageEvents = eventGroup({
  source: 'Radar Page',
  events: {
    /** True starts the Bluetooth scan on the robot, false stops it. */
    scanSwitched: type<boolean>(),
    /** Empties the list of detected tags. The payload is the robot ID. */
    listReset: type<string>(),
    /** The radar follows this tag from now on. `name` is empty as long as the tag did not tell its brand. */
    favouriteLocked: type<{ robotId: string; name: string; tagId: number; label: string }>(),
    /** The payload is the robot ID. */
    favouriteReleased: type<string>(),
    favouriteCalibrated: type<{ robotId: string; rssiAtOneMeter: number }>(),
  },
});

export const radarLinkEvents = eventGroup({
  source: 'Radar Link',
  events: {
    scanSwitchFailed: type<void>(),
  },
});
