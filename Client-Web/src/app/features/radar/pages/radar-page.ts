import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { interval, map } from 'rxjs';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { TagDetailsSheet } from '../components/tag-details-sheet';
import { RadarView } from '../../../shared/radar-view/radar-view';
import { describeTag, hasAddressId, modelName } from '../data-access/detected-tags';
import { RadarStore } from '../data-access/radar-store';
import { TagRef, radarPageEvents } from '../data-access/radar.events';
import { SavedTagsStore } from '../data-access/saved-tags-store';
import { TagTrend, calibrationLevel, describeDistance, isSavedTag, tagTrend } from '../data-access/tag-tracking';
import { TAG_ZONES, describeAge, tagZone } from '../data-access/tag-zone';

/** The robot reports every second. After this silence the last report no longer counts. */
const SILENT_MS = 5000;
/** A tag sends every few seconds and the robot listens half of the time, so short gaps are normal. */
const SIGNAL_LOST_MS = 30_000;

const TREND_TEXTS: Record<TagTrend, string> = {
  closer: 'Getting closer',
  away: 'Moving away',
  steady: 'Not moving much',
};

/** The tag that the rings show: the one the user follows, or else the strongest one. */
interface TrackedTag {
  name: string;
  rssi: number;
  zone: number;
  heard: boolean;
  age: string;
}

/** What the buttons need to know about a row of the list. */
interface ListedTag {
  id: number;
  brand: string;
  name: string;
  canSave: boolean;
  isFavourite: boolean;
  isTracked: boolean;
}

interface Headline {
  title: string;
  detail: string;
}

@Component({
  selector: 'irb-radar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RadarView, TagDetailsSheet],
  templateUrl: './radar-page.html',
})
export class RadarPage {
  private readonly dispatcher = inject(Dispatcher);
  private readonly link = inject(RobotLink);
  private readonly session = inject(ActiveRobotSession);
  private readonly savedTags = inject(SavedTagsStore);
  protected readonly store = inject(RadarStore);

  private readonly radar = viewChild.required('radar', { read: ElementRef<HTMLElement> });
  protected readonly zones = TAG_ZONES;
  private readonly openedAt = Date.now();
  private readonly clock = toSignal(interval(1000).pipe(map(() => Date.now())), { initialValue: this.openedAt });
  // A report can be newer than the last tick of the clock.
  private readonly now = computed(() => Math.max(this.clock(), this.store.receivedAt()));

  /** The last report of the active robot, or null when it is silent. */
  protected readonly scan = computed(() => {
    const current = this.store.robotId() === this.session.activeRobot()?.id;
    return current && this.now() - this.store.receivedAt() < SILENT_MS ? this.store.scan() : null;
  });

  protected readonly listening = computed(() => this.scan()?.running === true && !this.scan()?.paused);

  protected readonly scanning = computed(() => this.scan()?.running === true);

  private readonly saved = computed(() => this.savedTags.saved()[this.session.activeRobot()?.id ?? ''] ?? []);

  /** The tag the user chose to follow. */
  protected readonly tracking = computed(() => this.saved().find((tag) => tag.tracked) ?? null);

  /** What to call that tag. */
  protected readonly trackingName = computed(() => {
    const tag = this.tracking();
    return tag && (tag.unnamed?.label ?? tag.name);
  });

  /** Everything this robot heard since the last Reset, with the favourites first. */
  protected readonly detected = computed(() => {
    const heard = this.store.detected()[this.session.activeRobot()?.id ?? ''] ?? [];
    const tags = heard.map((tag) => {
      const ageMs = Math.max(0, this.now() - tag.heardAt);
      const saved = this.saved().find((s) => isSavedTag(s, tag));
      return {
        ...tag,
        brand: tag.name,
        // Old robot software gives a tag without a name another number in the next scan.
        canSave: tag.name !== '' || hasAddressId(tag.id),
        isFavourite: saved?.favourite === true,
        isTracked: saved?.tracked === true,
        rssiAtOneMeter: saved?.rssiAtOneMeter ?? null,
        name: describeTag(tag),
        zone: tagZone(tag.rssi),
        heard: ageMs < SIGNAL_LOST_MS,
        age: describeAge(ageMs),
      };
    });
    return [...tags.filter((tag) => tag.isFavourite), ...tags.filter((tag) => !tag.isFavourite)];
  });

  private readonly openedId = signal<number | null>(null);
  /** The device whose details are open. It stays live, because it comes from the list. */
  protected readonly opened = computed(() => {
    const tag = this.detected().find((t) => t.id === this.openedId());
    if (!tag) return null;
    return {
      ...tag,
      kind: modelName(tag),
      zoneName: this.zones[tag.zone],
      live: this.listening() && tag.heard,
      distance: tag.rssiAtOneMeter === null ? null : describeDistance(tag.rssi, tag.rssiAtOneMeter),
      trend: tag.isTracked ? (this.trend()?.text ?? null) : null,
      firstHeard: describeAge(this.now() - (tag.firstHeardAt ?? tag.heardAt)),
    };
  });

  private readonly samples = computed(() =>
    this.savedTags.robotId() === this.session.activeRobot()?.id ? this.savedTags.samples() : [],
  );

  private readonly tracked = computed<TrackedTag | null>(() => {
    const tracking = this.trackingName();
    if (tracking === null) {
      // Favourites go first and then tags that told their brand, because phones nearby are often stronger.
      const heard = this.detected().filter((tag) => tag.heard);
      const rank = (tag: (typeof heard)[number]) => (tag.isFavourite ? 2 : tag.brand !== '' ? 1 : 0);
      return heard.sort((a, b) => rank(b) - rank(a) || b.rssi - a.rssi)[0] ?? null;
    }
    const last = this.samples().at(-1);
    if (!last) return this.detected().find((tag) => tag.isTracked) ?? null;
    const ageMs = this.now() - last.at;
    return {
      name: tracking,
      rssi: last.rssi,
      zone: tagZone(last.rssi),
      heard: ageMs < SIGNAL_LOST_MS,
      age: describeAge(ageMs),
    };
  });
  protected readonly inRange = computed(() => {
    const tag = this.tracked();
    return this.listening() && tag?.heard ? tag : null;
  });
  protected readonly noSignal = computed(() => this.listening() && !this.inRange());

  protected readonly trend = computed(() => {
    const trend = this.inRange() && this.tracking() ? tagTrend(this.samples(), this.now()) : null;
    return trend && { kind: trend, text: TREND_TEXTS[trend] };
  });

  protected readonly distance = computed(() => {
    const tag = this.inRange();
    const reference = this.tracking()?.rssiAtOneMeter ?? null;
    return tag && reference !== null ? describeDistance(tag.rssi, reference) : null;
  });

  protected readonly calibration = computed(() =>
    this.inRange() && this.tracking() ? calibrationLevel(this.samples(), this.now()) : null,
  );

  protected readonly headline = computed<Headline>(() => {
    const scan = this.scan();
    const tag = this.tracked();
    const tracking = this.trackingName();
    if (!scan) return this.silentHeadline();
    if (scan.problem) return { title: 'Bluetooth not started', detail: scan.problem };
    if (!scan.running)
      return { title: 'Bluetooth is off', detail: `Tap Start to look for ${tracking ?? 'devices nearby'}.` };
    if (scan.paused) return { title: 'Paused', detail: 'Bluetooth waits while the robot moves or works.' };
    if (tag?.heard) return { title: this.zones[tag.zone], detail: `${tag.name} · ${tag.rssi} dBm · ${tag.age}` };
    if (!tracking) return { title: 'Nothing nearby', detail: 'No device was heard in the last 30 seconds.' };
    return {
      title: 'No signal',
      detail: tag ? `${tag.name} · last heard ${tag.age} · ${this.zones[tag.zone]}` : `${tracking} was not heard yet.`,
    };
  });

  protected readonly radarLabel = computed(() => `${this.headline().title}. ${this.headline().detail}`);

  protected switchScan(on: boolean): void {
    this.dispatcher.dispatch(radarPageEvents.scanSwitched(on));
  }

  protected toggleFavourite(tag: ListedTag): void {
    const robotId = this.session.activeRobot()?.id;
    if (robotId) {
      this.dispatcher.dispatch(
        radarPageEvents.favouriteSwitched({ robotId, tag: this.ref(tag), on: !tag.isFavourite }),
      );
    }
  }

  /** Follows a device on the radar, and brings the radar into view because the list can be long. */
  protected select(tag: ListedTag): void {
    // Without a lasting number it cannot be followed. The details tell what to do about that.
    if (!tag.canSave) return this.open(tag);
    this.track(tag);
    this.radar().nativeElement.scrollIntoView?.({ behavior: 'smooth' });
  }

  protected open(tag: ListedTag): void {
    this.openedId.set(tag.id);
  }

  protected close(): void {
    this.openedId.set(null);
  }

  protected toggleTracking(tag: ListedTag): void {
    if (tag.isTracked) this.stopTracking();
    else this.track(tag);
  }

  protected stopTracking(): void {
    const robotId = this.session.activeRobot()?.id;
    if (robotId) this.dispatcher.dispatch(radarPageEvents.trackingStopped(robotId));
  }

  protected resetList(): void {
    const robotId = this.session.activeRobot()?.id;
    if (robotId) this.dispatcher.dispatch(radarPageEvents.listReset(robotId));
  }

  protected calibrate(): void {
    const robotId = this.session.activeRobot()?.id;
    const rssiAtOneMeter = this.calibration();
    if (robotId && rssiAtOneMeter !== null) {
      this.dispatcher.dispatch(radarPageEvents.trackedCalibrated({ robotId, rssiAtOneMeter }));
    }
  }

  private track(tag: ListedTag): void {
    const robotId = this.session.activeRobot()?.id;
    if (robotId) this.dispatcher.dispatch(radarPageEvents.tagTracked({ robotId, tag: this.ref(tag) }));
  }

  private ref(tag: ListedTag): TagRef {
    return { id: tag.id, name: tag.brand, label: tag.name };
  }

  private silentHeadline(): Headline {
    if (this.link.mode() === 'offline')
      return { title: 'Robot offline', detail: 'There is no connection to the robot.' };
    if (this.now() - this.openedAt < SILENT_MS) return { title: 'Connecting', detail: 'Waiting for the robot.' };
    return { title: 'No radar data', detail: 'The robot is offline or needs software 0.11.0 or newer. See Settings.' };
  }
}
