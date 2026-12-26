import { DetectedTag } from '../../../core/robot-link/robot-link.models';

/** One measurement of the tracked tag. */
export interface TagSample {
  /** Clock time in ms at which the robot heard the tag. */
  at: number;
  rssi: number;
}

/** A tag that this phone remembers. */
export interface SavedTag {
  /** The brand the tag tells, or empty. */
  name: string;
  /** Signal strength at 1 meter, or null while it was not calibrated. */
  rssiAtOneMeter: number | null;
  /** Only until the tag tells its brand: the number of its address, and what to call it. */
  unnamed?: { id: number; label: string };
  favourite: boolean;
  /** The radar follows this one. At most one per robot. */
  tracked: boolean;
}

/** Tells whether a detected tag is this saved one: by brand, or by address as long as there is no brand. */
export const isSavedTag = (saved: SavedTag, tag: { id: number; name: string }): boolean =>
  saved.unnamed ? saved.unnamed.id === tag.id : saved.name === tag.name;

export type TagTrend = 'closer' | 'away' | 'steady';

export const TRACK_MS = 120_000;
const RECENT_MS = 6000;
const COMPARE_MS = 20_000;
/** Smaller changes also happen while the tag lies still. */
const MOVED_DB = 6;
/** How fast a signal fades indoors, times ten. Walls and people make it vary a lot. */
const FADE = 25;
/** The real distance is easily this many times smaller or larger than the calculated one. */
const UNCERTAINTY = 1.6;

const average = (samples: readonly TagSample[]): number =>
  samples.reduce((sum, sample) => sum + sample.rssi, 0) / samples.length;

/**
 * Finds a saved tag by its name, because the Bluetooth address of a tag changes all the time. Without a name there is
 * only the address, which works until it changes.
 * Of two tags with the same name it stays with the one it followed, as long as that one is heard.
 */
export function findSavedTag(
  devices: readonly DetectedTag[],
  saved: SavedTag,
  followedId: number | null,
): DetectedTag | null {
  const candidates = devices.filter((tag) => isSavedTag(saved, tag));
  const followed = candidates.find((tag) => tag.id === followedId && tag.ageMs < COMPARE_MS);
  return followed ?? candidates.sort((a, b) => a.ageMs - b.ageMs)[0] ?? null;
}

/** Compares the last seconds with the time just before. Null as long as there is too little to compare. */
export function tagTrend(samples: readonly TagSample[], now: number): TagTrend | null {
  const recent = samples.filter((sample) => now - sample.at <= RECENT_MS);
  const before = samples.filter((sample) => now - sample.at > RECENT_MS && now - sample.at <= COMPARE_MS);
  if (recent.length < 2 || before.length < 2) return null;
  const change = average(recent) - average(before);
  if (Math.abs(change) < MOVED_DB) return 'steady';
  return change > 0 ? 'closer' : 'away';
}

/** The strength at 1 meter: the average of the last 10 seconds, or null with too few measurements. */
export function calibrationLevel(samples: readonly TagSample[], now: number): number | null {
  const recent = samples.filter((sample) => now - sample.at <= 10_000);
  return recent.length < 3 ? null : average(recent);
}

/** A range on purpose: one number would look much more exact than Bluetooth is. */
export function describeDistance(rssi: number, rssiAtOneMeter: number): string {
  const meters = 10 ** ((rssiAtOneMeter - rssi) / FADE);
  const from = Math.max(1, Math.round(meters / UNCERTAINTY));
  const to = Math.round(meters * UNCERTAINTY);
  if (to <= 1) return 'within 1 m';
  if (from > 20) return 'more than 20 m';
  return meters / UNCERTAINTY < 1 ? `within ${to} m` : `about ${from} to ${to} m`;
}
