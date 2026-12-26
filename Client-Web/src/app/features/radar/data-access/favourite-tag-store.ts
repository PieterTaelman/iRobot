import { inject } from '@angular/core';
import { signalStore, withState } from '@ngrx/signals';
import { Events, on, withEventHandlers, withReducer } from '@ngrx/signals/events';
import { distinctUntilChanged, map, merge, tap } from 'rxjs';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { radarPageEvents } from './radar.events';
import { FavouriteTag, TRACK_MS, TagSample, findFavourite } from './tag-tracking';

interface FavouriteTagState {
  /** By robot ID, saved on this phone. */
  favourites: Record<string, FavouriteTag | undefined>;
  /** The robot that `samples` belongs to. */
  robotId: string | null;
  /** Number of the followed tag in the running scan. */
  followedId: number | null;
  /** The last minutes of the favourite, oldest first. */
  samples: TagSample[];
}

const FAVOURITES_KEY = 'irb.radar.favourites';
/** The age of the same measurement differs a little between two reports. */
const SAME_SAMPLE_MS = 300;

const nothingFollowed = { followedId: null, samples: [] };

function loadFavourites(): FavouriteTagState['favourites'] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? '{}');
    return saved && typeof saved === 'object' ? (saved as FavouriteTagState['favourites']) : {};
  } catch {
    return {};
  }
}

/** Follows the tag that was locked as favourite, also after it changed its address. */
export const FavouriteTagStore = signalStore(
  { providedIn: 'root' },
  withState((): FavouriteTagState => ({ favourites: loadFavourites(), robotId: null, ...nothingFollowed })),
  withReducer(
    on(radarPageEvents.favouriteLocked, ({ payload: { robotId, name, tagId, label } }, state) => ({
      favourites: {
        ...state.favourites,
        [robotId]: { name, rssiAtOneMeter: null, ...(name ? {} : { unnamed: { id: tagId, label } }) },
      },
      robotId,
      followedId: tagId,
      samples: [],
    })),
    on(radarPageEvents.favouriteReleased, ({ payload: robotId }, state) => ({
      favourites: { ...state.favourites, [robotId]: undefined },
      ...nothingFollowed,
    })),
    on(radarPageEvents.favouriteCalibrated, ({ payload: { robotId, rssiAtOneMeter } }, state) => {
      const favourite = state.favourites[robotId];
      return favourite ? { favourites: { ...state.favourites, [robotId]: { ...favourite, rssiAtOneMeter } } } : {};
    }),
    on(robotLinkEvents.tagScanReceived, ({ payload: { robotId, scan } }, state) => {
      const favourite = state.favourites[robotId];
      if (!favourite) return {};
      const samples = state.robotId === robotId ? state.samples : [];
      // The robot counts its tags from 1 again in the next scan, so an old number could point to another tag.
      if (!scan.running) return { robotId, samples, followedId: null };
      const tag = findFavourite(scan.devices, favourite, state.robotId === robotId ? state.followedId : null);
      if (!tag) return { robotId, samples };
      const now = Date.now();
      const at = now - tag.ageMs;
      const last = samples.at(-1);
      return {
        robotId,
        // From now on the name finds it again, also after its address changes.
        ...(favourite.unnamed && tag.name
          ? {
              favourites: {
                ...state.favourites,
                [robotId]: { name: tag.name, rssiAtOneMeter: favourite.rssiAtOneMeter },
              },
            }
          : {}),
        followedId: tag.id,
        samples:
          last && at - last.at < SAME_SAMPLE_MS
            ? samples
            : [...samples.filter((sample) => now - sample.at < TRACK_MS), { at, rssi: tag.rssi }],
      };
    }),
  ),
  withEventHandlers((store, events = inject(Events)) => ({
    save$: merge(
      events.on(radarPageEvents.favouriteLocked),
      events.on(radarPageEvents.favouriteReleased),
      events.on(radarPageEvents.favouriteCalibrated),
      events.on(robotLinkEvents.tagScanReceived),
    ).pipe(
      map(() => store.favourites()),
      distinctUntilChanged(),
      tap((favourites) => localStorage.setItem(FAVOURITES_KEY, JSON.stringify(favourites))),
    ),
  })),
);
