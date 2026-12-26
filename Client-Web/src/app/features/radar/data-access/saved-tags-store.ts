import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { distinctUntilChanged, map, merge, tap } from 'rxjs';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { DetectedTag } from '../../../core/robot-link/robot-link.models';
import { TagRef, radarPageEvents } from './radar.events';
import { SavedTag, TRACK_MS, TagSample, findSavedTag, isSavedTag } from './tag-tracking';

interface SavedTagsState {
  /** By robot ID, saved on this phone. */
  saved: Record<string, SavedTag[] | undefined>;
  /** The robot that `samples` belongs to. */
  robotId: string | null;
  /** Number of the tracked tag in the running scan. */
  trackedId: number | null;
  /** The last minutes of the tracked tag, oldest first. */
  samples: TagSample[];
}

// Before favourites and tracking were two things, this held one tag per robot instead of a list.
const SAVED_KEY = 'irb.radar.favourites';
/** The age of the same measurement differs a little between two reports. */
const SAME_SAMPLE_MS = 300;

const NO_TAGS: SavedTag[] = [];
const nothingTracked = { trackedId: null, samples: [] };

function loadSaved(): SavedTagsState['saved'] {
  try {
    const stored = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '{}') as Record<string, SavedTag[] | SavedTag>;
    return Object.fromEntries(
      Object.entries(stored ?? {}).map(([robotId, tags]) => [
        robotId,
        Array.isArray(tags) ? tags : [{ ...tags, favourite: true, tracked: true }],
      ]),
    );
  } catch {
    return {};
  }
}

/** Changes the saved tag that `ref` points to, or adds it. Tags without any use drop out. */
function change(tags: SavedTag[], ref: TagRef, changes: Partial<SavedTag>): SavedTag[] {
  const known = tags.some((tag) => isSavedTag(tag, ref));
  const added: SavedTag = {
    name: ref.name,
    rssiAtOneMeter: null,
    favourite: false,
    tracked: false,
    ...(ref.name ? {} : { unnamed: { id: ref.id, label: ref.label } }),
  };
  return (known ? tags : [...tags, added])
    .map((tag) => (isSavedTag(tag, ref) ? { ...tag, ...changes } : tag))
    .filter((tag) => tag.favourite || tag.tracked || tag.rssiAtOneMeter !== null);
}

const stopTracking = (tags: SavedTag[]): SavedTag[] =>
  tags
    .map((tag) => (tag.tracked ? { ...tag, tracked: false } : tag))
    .filter((tag) => tag.favourite || tag.rssiAtOneMeter !== null);

/** Finds tags by their name from the moment they tell it, because their address changes. */
function learnNames(tags: SavedTag[], devices: readonly DetectedTag[]): SavedTag[] {
  let result = tags;
  for (const old of tags) {
    const name = old.unnamed && devices.find((device) => device.id === old.unnamed?.id)?.name;
    if (!name) continue;
    const same = result.find((tag) => tag.name === name);
    const merged: SavedTag = {
      name,
      rssiAtOneMeter: old.rssiAtOneMeter ?? same?.rssiAtOneMeter ?? null,
      favourite: old.favourite || same?.favourite === true,
      tracked: old.tracked || same?.tracked === true,
    };
    result = result.filter((tag) => tag !== same).map((tag) => (tag === old ? merged : tag));
  }
  return result;
}

/** The favourites, and the one tag that the radar tracks, also after it changed its address. */
export const SavedTagsStore = signalStore(
  { providedIn: 'root' },
  withState((): SavedTagsState => ({ saved: loadSaved(), robotId: null, ...nothingTracked })),
  withReducer(
    on(radarPageEvents.favouriteSwitched, ({ payload: { robotId, tag, on: favourite } }, state) => ({
      saved: { ...state.saved, [robotId]: change(state.saved[robotId] ?? NO_TAGS, tag, { favourite }) },
    })),
    on(radarPageEvents.tagTracked, ({ payload: { robotId, tag } }, state) => {
      const tags = state.saved[robotId] ?? NO_TAGS;
      // Tapping the tracked tag again must not throw its measurements away.
      if (tags.some((saved) => saved.tracked && isSavedTag(saved, tag))) return {};
      return {
        saved: { ...state.saved, [robotId]: change(stopTracking(tags), tag, { tracked: true }) },
        robotId,
        trackedId: tag.id,
        samples: [],
      };
    }),
    on(radarPageEvents.trackingStopped, ({ payload: robotId }, state) => ({
      saved: { ...state.saved, [robotId]: stopTracking(state.saved[robotId] ?? NO_TAGS) },
      ...nothingTracked,
    })),
    on(radarPageEvents.trackedCalibrated, ({ payload: { robotId, rssiAtOneMeter } }, state) => ({
      saved: {
        ...state.saved,
        [robotId]: state.saved[robotId]?.map((tag) => (tag.tracked ? { ...tag, rssiAtOneMeter } : tag)),
      },
    })),
    on(robotLinkEvents.tagScanReceived, ({ payload: { robotId, scan } }, state) => {
      const before = state.saved[robotId] ?? NO_TAGS;
      const tags = learnNames(before, scan.devices);
      const saved = tags === before ? state.saved : { ...state.saved, [robotId]: tags };
      const tracked = tags.find((tag) => tag.tracked);
      if (!tracked) return { saved };
      const samples = state.robotId === robotId ? state.samples : [];
      // Old robot software counts its tags from 1 again in the next scan, so a number could point to another tag.
      if (!scan.running) return { saved, robotId, samples, trackedId: null };
      const device = findSavedTag(scan.devices, tracked, state.robotId === robotId ? state.trackedId : null);
      if (!device) return { saved, robotId, samples };
      const now = Date.now();
      const at = now - device.ageMs;
      const last = samples.at(-1);
      return {
        saved,
        robotId,
        trackedId: device.id,
        samples:
          last && at - last.at < SAME_SAMPLE_MS
            ? samples
            : [...samples.filter((sample) => now - sample.at < TRACK_MS), { at, rssi: device.rssi }],
      };
    }),
  ),
  withEventHandlers((store, events = inject(Events)) => ({
    save$: merge(
      events.on(radarPageEvents.favouriteSwitched),
      events.on(radarPageEvents.tagTracked),
      events.on(radarPageEvents.trackingStopped),
      events.on(radarPageEvents.trackedCalibrated),
      events.on(robotLinkEvents.tagScanReceived),
    ).pipe(
      map(() => store.saved()),
      distinctUntilChanged(),
      tap((saved) => localStorage.setItem(SAVED_KEY, JSON.stringify(saved))),
    ),
  })),
);
