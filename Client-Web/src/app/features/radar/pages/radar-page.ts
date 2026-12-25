import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { interval, map } from 'rxjs';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { DetectedTag } from '../../../core/robot-link/robot-link.models';
import { RadarView } from '../../../shared/radar-view/radar-view';
import { RadarStore } from '../data-access/radar-store';
import { radarPageEvents } from '../data-access/radar.events';
import { TAG_ZONES, describeAge, tagZone } from '../data-access/tag-zone';

/** The robot reports every second. After this silence the last report no longer counts. */
const SILENT_MS = 5000;
/** A tag sends every few seconds and the robot listens half of the time, so short gaps are normal. */
const SIGNAL_LOST_MS = 30_000;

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

  /** The list of the running scan, or else what the last scan of this robot found. */
  protected readonly detected = computed(() => {
    const last = this.store.lastResult();
    const result = this.scanning()
      ? { devices: this.scan()?.devices ?? [], receivedAt: this.store.receivedAt() }
      : last?.robotId === this.session.activeRobot()?.id
        ? last
        : null;
    return (result?.devices ?? []).map((tag) => {
      const ageMs = tag.ageMs + this.now() - (result?.receivedAt ?? 0);
      return {
        id: tag.id,
        isDog: tag.kind === 'dog',
        name: tag.name || 'Unknown tag',
        hint: this.hint(tag),
        rssi: tag.rssi,
        zone: tagZone(tag.rssi),
        heard: ageMs < SIGNAL_LOST_MS,
        age: describeAge(ageMs),
      };
    });
  });

  private readonly dog = computed(() => this.detected().find((tag) => tag.isDog) ?? null);
  protected readonly dogInRange = computed(() => {
    const dog = this.dog();
    return this.listening() && dog?.heard ? dog : null;
  });
  protected readonly noSignal = computed(() => this.listening() && !this.dogInRange());

  protected readonly headline = computed<Headline>(() => {
    const scan = this.scan();
    const dog = this.dog();
    if (!scan) return this.silentHeadline();
    if (scan.problem) return { title: 'Bluetooth not started', detail: scan.problem };
    if (!scan.running) return { title: 'Bluetooth is off', detail: "Tap Start to look for the dog's tag." };
    if (scan.paused) return { title: 'Paused', detail: 'Bluetooth waits while the robot moves or works.' };
    if (dog?.heard) return { title: this.zones[dog.zone], detail: `${dog.name} · ${dog.rssi} dBm · ${dog.age}` };
    return {
      title: 'No signal',
      detail: dog
        ? `${dog.name} · last heard ${dog.age} · ${this.zones[dog.zone]}`
        : "The dog's tag was not heard yet.",
    };
  });

  protected readonly radarLabel = computed(() => `${this.headline().title}. ${this.headline().detail}`);

  protected switchScan(on: boolean): void {
    this.dispatcher.dispatch(radarPageEvents.scanSwitched(on));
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
        return 'Did not tell its brand';
    }
  }
}
