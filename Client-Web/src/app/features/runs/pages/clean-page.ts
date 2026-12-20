import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Dispatcher } from '@ngrx/signals/events';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { RobotsStore } from '../../robots/data-access/robots-store';
import { robotsPageEvents } from '../../robots/data-access/robots.events';
import { RunsStore } from '../data-access/runs-store';
import { runsPageEvents } from '../data-access/runs.events';

@Component({
  selector: 'irb-clean-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MapCanvas],
  template: `
    <div class="mx-auto flex max-w-lg flex-col gap-4 p-4">
      <h1 class="font-display text-xl font-bold text-irb-text">Clean</h1>

      <irb-map-canvas
        [height]="260"
        [workAreas]="canvasAreas()"
        [noGoZones]="canvasNoGos()"
        [channels]="canvasChannels()"
        [trail]="runsStore.selected()?.trail ?? []"
        [pose]="canvasPose()"
        (areaSelected)="toggleArea($event)"
      />

      @if (mapsStore.selected(); as map) {
        <div class="flex flex-wrap gap-2">
          @for (a of map.workAreas; track a.id) {
            <button
              type="button"
              class="irb-touch rounded-lg border px-3 text-sm font-medium"
              [class.border-emerald-500]="isSelected(a.id)"
              [class.bg-emerald-950/60]="isSelected(a.id)"
              [class.border-irb-border]="!isSelected(a.id)"
              (click)="toggleArea(a.id)"
            >
              {{ a.name }}
            </button>
          }
        </div>
      } @else {
        <p class="text-sm text-irb-muted">Select a map in the Map tab first to choose areas to clean.</p>
      }

      <label class="flex items-center gap-2 text-sm text-irb-text">
        <input type="checkbox" [(ngModel)]="cleaningMotors" />
        Turn on brushes and vacuum
      </label>

      <div class="grid grid-cols-2 gap-3">
        <button
          type="button"
          class="irb-touch rounded-xl bg-emerald-600 text-base font-bold text-white disabled:opacity-40"
          [disabled]="selectedAreaIds().length === 0 || runsStore.starting()"
          (click)="startClean()"
        >
          Start Clean
        </button>
        <button
          type="button"
          class="irb-touch rounded-xl bg-red-600 text-base font-bold text-white"
          (click)="stopClean()"
        >
          Stop
        </button>
      </div>

      @if (link.latestTelemetry()?.run; as live) {
        <div class="rounded-xl border border-irb-border bg-irb-panel p-3 text-sm">
          <div class="font-semibold text-irb-text">Live run: {{ live.state }}</div>
          <div class="text-irb-muted">
            Coverage {{ live.coveragePercent }}% · {{ live.bumps }} bumps · {{ (live.distanceMm / 1000).toFixed(1) }} m
          </div>
        </div>
      }
    </div>
  `,
})
export class CleanPage implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  private readonly robotsStore = inject(RobotsStore);
  protected readonly mapsStore = inject(MapsStore);
  protected readonly runsStore = inject(RunsStore);
  protected readonly link = inject(RobotLink);

  protected readonly selectedAreaIds = signal<string[]>([]);
  protected cleaningMotors = true;

  protected readonly canvasAreas = computed(() =>
    (this.mapsStore.selected()?.workAreas ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      polygon: a.polygon,
      selected: this.selectedAreaIds().includes(a.id),
    })),
  );
  protected readonly canvasNoGos = computed(() =>
    (this.mapsStore.selected()?.noGoZones ?? []).map((z) => ({
      id: z.id,
      name: z.name,
      polygon: z.polygon,
    })),
  );
  protected readonly canvasChannels = computed(() =>
    (this.mapsStore.selected()?.channels ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      polyline: c.polyline,
      widthMm: c.widthMm,
    })),
  );
  protected readonly canvasPose = computed(() => {
    const t = this.link.latestTelemetry();
    return t ? { x: t.x, y: t.y, theta: t.theta } : null;
  });

  ngOnInit(): void {
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 10 }));
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
  }

  protected isSelected(areaId: string): boolean {
    return this.selectedAreaIds().includes(areaId);
  }

  protected toggleArea(areaId: string): void {
    this.selectedAreaIds.update((cur) => (cur.includes(areaId) ? cur.filter((id) => id !== areaId) : [...cur, areaId]));
  }

  protected startClean(): void {
    const robot = this.robotsStore.robots()[0];
    if (!robot || this.selectedAreaIds().length === 0) return;
    this.dispatcher.dispatch(
      runsPageEvents.startSubmitted({
        robotId: robot.id,
        areaIds: this.selectedAreaIds(),
        cleaningMotors: this.cleaningMotors,
      }),
    );
  }

  protected stopClean(): void {
    const active = this.runsStore.selected();
    if (active) {
      this.dispatcher.dispatch(runsPageEvents.stopClicked(active.id));
    } else {
      this.link.sendStop();
    }
  }
}
