import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';

export const radarPageEvents = eventGroup({
  source: 'Radar Page',
  events: {
    /** True starts the Bluetooth scan on the robot, false stops it. */
    scanSwitched: type<boolean>(),
  },
});

export const radarLinkEvents = eventGroup({
  source: 'Radar Link',
  events: {
    scanSwitchFailed: type<void>(),
  },
});
