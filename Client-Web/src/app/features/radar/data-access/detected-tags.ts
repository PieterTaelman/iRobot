import { DetectedTag } from '../../../core/robot-link/robot-link.models';

/** A tag in the list, with the clock time in ms at which the robot last heard it. */
export type HeardTag = Omit<DetectedTag, 'ageMs'> & { heardAt: number };

/** Only the user empties the list. This end is far away, but the storage of the browser is not endless. */
const MAX_TAGS = 500;

const MODEL_NAMES: Record<NonNullable<DetectedTag['model']>, string> = {
  accessory: 'Find My tag',
  airtag: 'AirTag',
  airpods: 'AirPods',
  apple: 'Apple',
};

/** Robot software before 0.12.0 counts its tags 1, 2, 3 in every scan. Newer numbers belong to a Bluetooth address. */
export const hasAddressId = (id: number): boolean => id > 0xffff;

/** The brand, or else the kind of device with a short code of its address to tell the rows apart. */
export function describeTag(tag: Pick<DetectedTag, 'id' | 'name' | 'model'>): string {
  if (tag.name) return tag.name;
  const model = tag.model ? MODEL_NAMES[tag.model] : 'Unknown tag';
  return hasAddressId(tag.id) ? `${model} ${(tag.id & 0xffff).toString(16).toUpperCase().padStart(4, '0')}` : model;
}

/** Gives old counters a number that the next scan cannot use again, so it does not overwrite those tags. */
export function releaseCounters(tags: readonly HeardTag[]): HeardTag[] {
  let free = Math.min(0, ...tags.map((tag) => tag.id));
  return tags.map((tag) => (tag.id > 0 && !hasAddressId(tag.id) ? { ...tag, id: --free } : tag));
}

/**
 * Adds a report of the robot to the list. Tags the robot no longer reports stay, with the newest first. A tag that comes
 * back under a new address replaces its old row when it tells the same brand.
 */
export function mergeReport(tags: readonly HeardTag[], report: readonly HeardTag[]): HeardTag[] {
  const silent = tags
    .filter((old) => !report.some((tag) => tag.id === old.id || (tag.name !== '' && tag.name === old.name)))
    .sort((a, b) => b.heardAt - a.heardAt);
  return [...report, ...silent].slice(0, MAX_TAGS);
}
