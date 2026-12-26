import { DetectedTag } from '../../../core/robot-link/robot-link.models';

/** A tag in the list, with the clock time in ms at which the robot last heard it. */
export type HeardTag = Omit<DetectedTag, 'ageMs'> & {
  heardAt: number;
  /** Since the last Reset. Missing in a report that is not merged yet. */
  firstHeardAt?: number;
  strongest?: number;
};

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

/** What kind of device it is. */
export const modelName = (tag: Pick<DetectedTag, 'model'>): string =>
  (tag.model && MODEL_NAMES[tag.model]) || 'Unknown tag';

/** The brand, or else the kind of device with a short code of its address to tell the rows apart. */
export function describeTag(tag: Pick<DetectedTag, 'id' | 'name' | 'model'>): string {
  if (tag.name) return tag.name;
  const model = modelName(tag);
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
  const same = (a: HeardTag, b: HeardTag) => a.id === b.id || (a.name !== '' && a.name === b.name);
  const silent = tags.filter((old) => !report.some((tag) => same(tag, old))).sort((a, b) => b.heardAt - a.heardAt);
  const heard = report.map((tag) => {
    const old = tags.find((t) => t.id === tag.id) ?? tags.find((t) => same(t, tag));
    return {
      ...tag,
      firstHeardAt: old?.firstHeardAt ?? tag.heardAt,
      strongest: Math.max(tag.rssi, old?.strongest ?? tag.rssi),
    };
  });
  return [...heard, ...silent].slice(0, MAX_TAGS);
}
