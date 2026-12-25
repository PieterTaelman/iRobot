import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';

export const radarPageEvents = eventGroup({
  source: 'Radar Page',
  events: {
    /** True starts the Bluetooth scan on the robot, false stops it. */
    scanSwitched: type<boolean>(),
    /** The radar follows this tag from now on. `tagId` is its number in the running scan, if there is one. */
    favouriteLocked: type<{ robotId: string; name: string; tagId: number | null }>(),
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
