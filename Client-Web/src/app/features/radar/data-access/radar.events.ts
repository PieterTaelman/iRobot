import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';

/** Points to a detected tag. */
export interface TagRef {
  id: number;
  /** The brand, or empty as long as the tag did not tell it. */
  name: string;
  /** What to call it without a brand. */
  label: string;
}

export const radarPageEvents = eventGroup({
  source: 'Radar Page',
  events: {
    /** True starts the Bluetooth scan on the robot, false stops it. */
    scanSwitched: type<boolean>(),
    /** Empties the list of detected tags. The payload is the robot ID. */
    listReset: type<string>(),
    favouriteSwitched: type<{ robotId: string; tag: TagRef; on: boolean }>(),
    /** The radar follows only this tag from now on, whether or not it is a favourite. */
    tagTracked: type<{ robotId: string; tag: TagRef }>(),
    /** The payload is the robot ID. */
    trackingStopped: type<string>(),
    trackedCalibrated: type<{ robotId: string; rssiAtOneMeter: number }>(),
  },
});

export const radarLinkEvents = eventGroup({
  source: 'Radar Link',
  events: {
    scanSwitchFailed: type<void>(),
  },
});
