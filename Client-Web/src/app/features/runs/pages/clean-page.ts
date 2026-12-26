import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { SchedulesStore } from '../../schedules/data-access/schedules-store';
import { schedulesPageEvents } from '../../schedules/data-access/schedules.events';
import { RunsStore } from '../data-access/runs-store';
import { runsPageEvents } from '../data-access/runs.events';

/**
 * Navimow-style Home & Clean Cockpit (new default route `/clean`).
 * Combines full-bleed map stage, floating quick tools (Map Editor, Remote, Recenter),
 * empty-map onboarding state, and bottom telemetry + CLEAN/HOME card.
 */
@Component({
  selector: 'irb-clean-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, MapCanvas],
  template: `
    <div
      class="flex h-[calc(var(--irb-stage-height)-var(--irb-topbar-height)-var(--irb-tabbar-height)-var(--irb-safe-bottom))] flex-col overflow-hidden"
    >
      <!-- Upper blueprint map stage -->
      <div class="irb-grid-bg relative flex-1 overflow-hidden">
        @if (mapsStore.selected(); as map) {
          @if (map.workAreas.length > 0) {
            <irb-map-canvas
              #mapCanvas
              [fillHeight]="true"
              [workAreas]="canvasAreas()"
              [noGoZones]="canvasNoGos()"
              [channels]="canvasChannels()"
              [trail]="runsStore.selected()?.trail ?? []"
              [pose]="canvasPose()"
              (areaSelected)="toggleArea($event)"
            />

            <!-- Right-edge floating action buttons -->
            <div class="absolute right-3 bottom-4 z-10 flex flex-col gap-2">
              <ng-container [ngTemplateOutlet]="radarLink" />
              <a
                routerLink="/map"
                aria-label="Open map editor"
                class="irb-icon-btn flex-col gap-0.5 rounded-2xl px-2 py-1.5 text-[10px] font-bold text-irb-text no-underline"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  class="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3zM9 3v15M15 6v15"
                  />
                </svg>
                <span class="tabular-nums">{{ totalAreaSqm() }}m²</span>
              </a>

              <a
                routerLink="/remote"
                aria-label="Open remote control"
                class="irb-icon-btn h-12 w-12 rounded-2xl text-irb-text no-underline"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  class="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <rect x="2" y="6" width="20" height="12" rx="6" />
                  <path stroke-linecap="round" d="M7 12h4M9 10v4" />
                  <circle cx="15.5" cy="11" r="1" fill="currentColor" stroke="none" />
                  <circle cx="17.5" cy="13" r="1" fill="currentColor" stroke="none" />
                </svg>
              </a>

              <button
                type="button"
                aria-label="Recenter map"
                class="irb-icon-btn h-12 w-12 rounded-2xl"
                (click)="recenterMap()"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  class="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path stroke-linecap="round" d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>
              </button>
            </div>
          } @else {
            <div class="flex h-full flex-col items-center justify-center px-6 text-center">
              <div class="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-irb-panel shadow-sm">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 48 48"
                  class="h-12 w-12"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M8 34l10-4 12 4 10-4V12l-10 4-12-4-10 4v18z"
                    class="text-irb-muted"
                  />
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M28 18l8-8 4 4-8 8-5 1 1-5z"
                    class="text-irb-accent"
                  />
                </svg>
              </div>
              <h2 class="m-0 font-display text-lg font-bold text-irb-text">Finish mapping {{ map.name }}</h2>
              <p class="mt-1 mb-4 max-w-xs text-xs text-irb-muted">
                Drive around your room edge to add a work area so your Roomba knows where to clean.
              </p>
              <a routerLink="/map/wizard" class="irb-btn-primary min-h-12 px-6 text-sm">+ Record boundary</a>
            </div>
          }
        } @else {
          <!-- Empty map onboarding state -->
          <div class="flex h-full flex-col items-center justify-center px-6 text-center">
            <div class="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-irb-panel shadow-sm">
              <svg
                aria-hidden="true"
                viewBox="0 0 48 48"
                class="h-12 w-12"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M8 34l10-4 12 4 10-4V12l-10 4-12-4-10 4v18z"
                  class="text-irb-muted"
                />
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M28 18l8-8 4 4-8 8-5 1 1-5z"
                  class="text-irb-accent"
                />
              </svg>
            </div>
            <h2 class="m-0 font-display text-lg font-bold text-irb-text">There is no map yet.</h2>
            <p class="mt-1 mb-4 max-w-xs text-xs text-irb-muted">
              Create a map so your Roomba knows where to clean, areas to avoid, and channels between rooms.
            </p>
            <div class="flex items-center gap-2">
              <a routerLink="/map/wizard" class="irb-btn-primary min-h-12 px-6 text-sm">+ Create a map</a>
              <a routerLink="/remote" class="irb-btn-charcoal min-h-12 px-4 text-sm">Remote</a>
            </div>
          </div>
        }

        @if (!mapsStore.selected()?.workAreas?.length) {
          <div class="absolute right-3 bottom-4 z-10"><ng-container [ngTemplateOutlet]="radarLink" /></div>
        }

        <ng-template #radarLink>
          <a
            routerLink="/radar"
            aria-label="Open radar"
            class="irb-icon-btn h-12 w-12 rounded-2xl text-irb-text no-underline"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="h-5 w-5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="4.5" />
              <path stroke-linecap="round" d="M12 12l6.4-6.4" />
            </svg>
          </a>
        </ng-template>

        <!-- Bottom-left floating status badge -->
        <div
          class="absolute bottom-4 left-3 z-10 flex items-center gap-2 rounded-full bg-irb-panel/92 px-3 py-1.5 text-xs font-semibold text-irb-text shadow-sm backdrop-blur-sm"
        >
          <span
            class="flex h-5 w-5 items-center justify-center rounded-full"
            [class.bg-irb-ok-soft]="isLiveRun() || link.mode() !== 'offline'"
            [class.text-irb-ok]="isLiveRun() || link.mode() !== 'offline'"
            [class.bg-irb-charcoal]="!isLiveRun() && link.mode() === 'offline'"
            [class.text-white]="!isLiveRun() && link.mode() === 'offline'"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" class="h-3 w-3" fill="currentColor">
              <path d="M8 2L2 7h2v6h8V7h2L8 2z" />
            </svg>
          </span>
          <span>{{ statusPillLabel() }}</span>
        </div>
      </div>

      <!-- Bottom white Navimow cockpit card -->
      <section class="relative z-10 mx-3 mt-2 mb-3 flex flex-col gap-3 rounded-[26px] bg-irb-panel p-4 shadow-lg">
        <!-- Telemetry & vacuum toggle strip -->
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-3 text-xs font-semibold text-irb-text">
            <span class="flex items-center gap-1">
              <span
                class="inline-block h-2 w-2 rounded-full"
                [class.bg-irb-ok]="link.mode() !== 'offline'"
                [class.bg-slate-400]="link.mode() === 'offline'"
              ></span>
              {{ link.mode() === 'direct' ? 'Direct' : link.mode() === 'relay' ? 'Relay' : 'Offline' }}
            </span>
            <span class="flex items-center gap-1 tabular-nums">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                class="h-4 w-4 text-irb-muted"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              >
                <rect x="2" y="7" width="18" height="10" rx="2" />
                <path stroke-linecap="round" d="M22 10v4" />
              </svg>
              {{ batteryPercent() }}%
            </span>
          </div>

          <button
            type="button"
            class="irb-touch min-h-9 cursor-pointer rounded-full border-0 px-3 text-xs font-semibold transition-colors"
            [class.bg-irb-accent-soft]="cleaningMotors()"
            [class.text-irb-accent]="cleaningMotors()"
            [class.bg-irb-subtle]="!cleaningMotors()"
            [class.text-irb-muted]="!cleaningMotors()"
            (click)="cleaningMotors.set(!cleaningMotors())"
          >
            {{ cleaningMotors() ? 'Brushes ON' : 'Dry drive' }}
          </button>
        </div>

        <!-- Metrics row -->
        <div class="grid grid-cols-2 items-end gap-3 px-1">
          <div>
            <div class="font-display text-3xl leading-none font-bold text-irb-text tabular-nums">
              @if (liveRun(); as live) {
                {{ live.coveragePercent }}<span class="ml-0.5 text-lg font-semibold text-irb-muted">%</span>
              } @else {
                {{ selectedAreaSqm() }}<span class="ml-0.5 text-base font-semibold text-irb-muted">m²</span>
              }
            </div>
            <div class="mt-1 text-xs font-medium text-irb-muted">
              @if (liveRun()) {
                Coverage
              } @else if (selectedAreaIds().length > 0) {
                {{ selectedAreaIds().length }} area(s) selected
              } @else {
                Tap a room to select
              }
            </div>
          </div>

          <a routerLink="/history" class="text-right no-underline">
            @if (liveRun(); as live) {
              <div class="font-display text-3xl leading-none font-bold text-irb-text tabular-nums">
                {{ (live.distanceMm / 1000).toFixed(1)
                }}<span class="ml-0.5 text-base font-semibold text-irb-muted">m</span>
              </div>
              <div class="mt-1 text-xs font-medium text-irb-muted">{{ live.bumps }} bumps</div>
            } @else {
              <div class="font-display text-2xl leading-none font-bold text-irb-text tabular-nums">
                {{ nextScheduleLabel() }}
              </div>
              <div class="mt-1 text-xs font-semibold text-irb-muted">
                {{ enabledScheduleCount() > 0 ? enabledScheduleCount() + ' active ›' : 'Create schedule ›' }}
              </div>
            }
          </a>
        </div>

        <!-- Compact room selector pills -->
        @if (mapsStore.selected()?.workAreas; as areas) {
          @if (areas.length > 0) {
            <div class="flex gap-2 overflow-x-auto pb-0.5">
              @for (a of areas; track a.id) {
                @let idx = selectedAreaIds().indexOf(a.id);
                <button
                  type="button"
                  class="irb-touch min-h-9 shrink-0 cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors"
                  [class.border-irb-accent]="idx !== -1"
                  [class.bg-irb-accent-soft]="idx !== -1"
                  [class.text-irb-accent]="idx !== -1"
                  [class.border-irb-border]="idx === -1"
                  [class.bg-irb-panel]="idx === -1"
                  [class.text-irb-text]="idx === -1"
                  (click)="toggleArea(a.id)"
                >
                  @if (idx !== -1) {
                    <span class="mr-1 font-bold">{{ idx + 1 }}</span>
                  }
                  {{ a.name }}
                </button>
              }
            </div>
          }
        }

        <!-- Primary CTA row -->
        <div class="grid grid-cols-2 gap-3">
          @if (isLiveRun()) {
            <button type="button" class="irb-btn-primary uppercase" (click)="stopClean()">Stop</button>
          } @else {
            <button
              type="button"
              class="irb-btn-primary uppercase"
              [disabled]="selectedAreaIds().length === 0 || runsStore.starting() || !session.activeRobot()"
              (click)="startClean()"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="currentColor">
                <path d="M6 4l10 6-10 6V4z" />
              </svg>
              Clean
            </button>
          }

          <button type="button" class="irb-btn-charcoal uppercase" (click)="goHome()">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="currentColor">
              <path d="M10 2L2 8.5h2V17h12V8.5h2L10 2z" />
            </svg>
            Home
          </button>
        </div>
      </section>
    </div>
  `,
})
export class CleanPage implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  private readonly schedulesStore = inject(SchedulesStore);
  protected readonly session = inject(ActiveRobotSession);
  protected readonly mapsStore = inject(MapsStore);
  protected readonly runsStore = inject(RunsStore);
  protected readonly link = inject(RobotLink);

  private readonly mapCanvasRef = viewChild<MapCanvas>('mapCanvas');
  protected readonly selectedAreaIds = signal<string[]>([]);
  protected readonly cleaningMotors = signal(true);

  protected readonly liveRun = computed(() => this.link.latestTelemetry()?.run ?? null);
  protected readonly isLiveRun = computed(() => {
    const r = this.liveRun();
    return !!r && r.state !== 'Done' && r.state !== 'Aborted' && r.state !== 'Idle';
  });
  protected readonly batteryPercent = computed(() => this.link.latestTelemetry()?.batteryPercent ?? 0);

  protected readonly statusPillLabel = computed(() => {
    const run = this.liveRun();
    if (run && this.isLiveRun()) return run.state;
    if (this.link.mode() === 'direct') return 'Ready · Direct';
    if (this.link.mode() === 'relay') return 'Ready · Relay';
    return 'Idle';
  });

  protected readonly totalAreaSqm = computed(() => {
    const areas = this.mapsStore.selected()?.workAreas ?? [];
    const sum = areas.reduce((acc, a) => acc + a.areaSquareMeters, 0);
    return Math.round(sum);
  });

  protected readonly selectedAreaSqm = computed(() => {
    const map = this.mapsStore.selected();
    if (!map) return 0;
    const ids = this.selectedAreaIds();
    const target = ids.length > 0 ? map.workAreas.filter((a) => ids.includes(a.id)) : map.workAreas;
    return Math.round(target.reduce((acc, a) => acc + a.areaSquareMeters, 0));
  });

  protected readonly enabledScheduleCount = computed(
    () => this.schedulesStore.schedules().filter((s) => s.enabled).length,
  );

  protected readonly nextScheduleLabel = computed(() => {
    const first = this.schedulesStore.schedules().find((s) => s.enabled);
    return first ? first.timeOfDay : '-- --';
  });

  protected readonly canvasAreas = computed(() =>
    (this.mapsStore.selected()?.workAreas ?? []).map((a) => {
      const idx = this.selectedAreaIds().indexOf(a.id);
      return {
        id: a.id,
        name: a.name,
        polygon: a.polygon,
        selected: idx !== -1,
        orderBadge: idx !== -1 ? idx + 1 : undefined,
      };
    }),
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

  constructor() {
    effect(() => {
      const maps = this.mapsStore.maps();
      const selected = this.mapsStore.selected();
      if (!selected && maps.length > 0) {
        const activeMapId = this.session.activeRobot()?.activeMapId;
        const preferred = maps.find((m) => m.id === activeMapId) ?? maps[0];
        this.dispatcher.dispatch(mapsPageEvents.detailRequested(preferred.id));
      }
    });

    effect(() => {
      const map = this.mapsStore.selected();
      // Zones of a deleted or other map must not stay chosen, because the server refuses them.
      const known = this.selectedAreaIds().filter((id) => map?.workAreas.some((a) => a.id === id));
      if (known.length < this.selectedAreaIds().length) {
        this.selectedAreaIds.set(known);
      }
      if (map && this.selectedAreaIds().length === 0 && map.workAreas.length > 0) {
        const defaults = map.workAreas.filter((a) => a.cleanByDefault).map((a) => a.id);
        this.selectedAreaIds.set(defaults.length > 0 ? defaults : [map.workAreas[0].id]);
      }
    });
  }

  ngOnInit(): void {
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
    this.dispatcher.dispatch(schedulesPageEvents.loadRequested(undefined));
    this.dispatcher.dispatch(runsPageEvents.loadRequested());
  }

  protected toggleArea(areaId: string): void {
    this.selectedAreaIds.update((cur) => (cur.includes(areaId) ? cur.filter((id) => id !== areaId) : [...cur, areaId]));
  }

  protected recenterMap(): void {
    this.mapCanvasRef()?.recenter();
  }

  protected startClean(): void {
    const robot = this.session.activeRobot();
    if (!robot || this.selectedAreaIds().length === 0) return;
    this.dispatcher.dispatch(
      runsPageEvents.startSubmitted({
        robotId: robot.id,
        areaIds: this.selectedAreaIds(),
        cleaningMotors: this.cleaningMotors(),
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

  protected goHome(): void {
    this.link.sendDock();
  }
}
