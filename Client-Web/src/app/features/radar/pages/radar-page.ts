import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { interval, map } from 'rxjs';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { DetectedTag } from '../../../core/robot-link/robot-link.models';
import { RadarView } from '../../../shared/radar-view/radar-view';
import { FavouriteTagStore } from '../data-access/favourite-tag-store';
import { RadarStore } from '../data-access/radar-store';
import { radarPageEvents } from '../data-access/radar.events';
import { TagTrend, calibrationLevel, describeDistance, tagTrend } from '../data-access/tag-tracking';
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

/** The tag that the rings show: the favourite, or the dog's tag as long as there is no favourite. */
interface TrackedTag {
  name: string;
  rssi: number;
  zone: number;
  heard: boolean;
  age: string;
}

interface Headline {
  title: string;
  detail: string;
}

@Component({
  selector: 'irb-radar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RadarView],
  templateUrl: './radar-page.html',
})
export class RadarPage {
  private readonly dispatcher = inject(Dispatcher);
  private readonly link = inject(RobotLink);
  private readonly session = inject(ActiveRobotSession);
  private readonly favourites = inject(FavouriteTagStore);
  protected readonly store = inject(RadarStore);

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

  protected readonly favourite = computed(
    () => this.favourites.favourites()[this.session.activeRobot()?.id ?? ''] ?? null,
  );

  /** The list of the running scan, or else what the last scan of this robot found. */
  protected readonly detected = computed(() => {
    const last = this.store.lastResult();
    const result = this.scanning()
      ? { devices: this.scan()?.devices ?? [], receivedAt: this.store.receivedAt() }
      : last?.robotId === this.session.activeRobot()?.id
        ? last
        : null;
    const favourite = this.favourite()?.name;
    const tags = (result?.devices ?? []).map((tag) => {
      const ageMs = tag.ageMs + this.now() - (result?.receivedAt ?? 0);
      return {
        id: tag.id,
        // Without a name it could not be found again after its address changes.
        canLock: tag.name !== '',
        isFavourite: tag.name !== '' && tag.name === favourite,
        isDog: tag.kind === 'dog',
        name: tag.name || 'Unknown tag',
        hint: this.hint(tag),
        rssi: tag.rssi,
        zone: tagZone(tag.rssi),
        heard: ageMs < SIGNAL_LOST_MS,
        age: describeAge(ageMs),
      };
    });
    return [...tags.filter((tag) => tag.isFavourite), ...tags.filter((tag) => !tag.isFavourite)];
  });

  private readonly samples = computed(() =>
    this.favourites.robotId() === this.session.activeRobot()?.id ? this.favourites.samples() : [],
  );

  private readonly tracked = computed<TrackedTag | null>(() => {
    const favourite = this.favourite();
    if (!favourite) return this.detected().find((tag) => tag.isDog) ?? null;
    const last = this.samples().at(-1);
    if (!last) return null;
    const ageMs = this.now() - last.at;
    return {
      name: favourite.name,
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
    const trend = this.inRange() && this.favourite() ? tagTrend(this.samples(), this.now()) : null;
    return trend && { kind: trend, text: TREND_TEXTS[trend] };
  });

  protected readonly distance = computed(() => {
    const tag = this.inRange();
    const reference = this.favourite()?.rssiAtOneMeter ?? null;
    return tag && reference !== null ? describeDistance(tag.rssi, reference) : null;
  });

  protected readonly calibration = computed(() =>
    this.inRange() && this.favourite() ? calibrationLevel(this.samples(), this.now()) : null,
  );

  protected readonly headline = computed<Headline>(() => {
    const scan = this.scan();
    const tag = this.tracked();
    const favourite = this.favourite();
    if (!scan) return this.silentHeadline();
    if (scan.problem) return { title: 'Bluetooth not started', detail: scan.problem };
    if (!scan.running)
      return { title: 'Bluetooth is off', detail: `Tap Start to look for ${favourite?.name ?? "the dog's tag"}.` };
    if (scan.paused) return { title: 'Paused', detail: 'Bluetooth waits while the robot moves or works.' };
    if (tag?.heard) return { title: this.zones[tag.zone], detail: `${tag.name} · ${tag.rssi} dBm · ${tag.age}` };
    return {
      title: 'No signal',
      detail: tag
        ? `${tag.name} · last heard ${tag.age} · ${this.zones[tag.zone]}`
        : `${favourite?.name ?? "The dog's tag"} was not heard yet.`,
    };
  });

  protected readonly radarLabel = computed(() => `${this.headline().title}. ${this.headline().detail}`);

  protected switchScan(on: boolean): void {
    this.dispatcher.dispatch(radarPageEvents.scanSwitched(on));
  }

  protected toggleFavourite(tag: { id: number; name: string; isFavourite: boolean }): void {
    const robotId = this.session.activeRobot()?.id;
    if (!robotId) return;
    this.dispatcher.dispatch(
      tag.isFavourite
        ? radarPageEvents.favouriteReleased(robotId)
        : radarPageEvents.favouriteLocked({ robotId, name: tag.name, tagId: this.scanning() ? tag.id : null }),
    );
  }

  protected releaseFavourite(): void {
    const robotId = this.session.activeRobot()?.id;
    if (robotId) this.dispatcher.dispatch(radarPageEvents.favouriteReleased(robotId));
  }

  protected calibrate(): void {
    const robotId = this.session.activeRobot()?.id;
    const rssiAtOneMeter = this.calibration();
    if (robotId && rssiAtOneMeter !== null) {
      this.dispatcher.dispatch(radarPageEvents.favouriteCalibrated({ robotId, rssiAtOneMeter }));
    }
  }

  private silentHeadline(): Headline {
    if (this.link.mode() === 'offline')
      return { title: 'Robot offline', detail: 'There is no connection to the robot.' };
    if (this.now() - this.openedAt < SILENT_MS) return { title: 'Connecting', detail: 'Waiting for the robot.' };
    return { title: 'No radar data', detail: 'The robot is offline or needs software 0.11.0 or newer. See Settings.' };
  }

  private hint(tag: DetectedTag): string {
    switch (tag.kind) {
      case 'dog':
        return "Dog's tag";
      case 'other':
        return 'Another tag';
      default:
        return 'No name yet, so it cannot be locked';
    }
  }
}
