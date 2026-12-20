import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { Subscription } from 'rxjs';
import { WakeLockService } from '../../../core/device/wake-lock';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { GeoPoint } from '../../../core/robot-link/robot-link.models';
import { DualStickInput, mixDualStickDrive } from '../../../shared/joystick/drive-mixer';
import { DualJoystick } from '../../../shared/joystick/dual-joystick';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { AppSettingsStore } from '../../settings/data-access/app-settings-store';

type WizardStep = 'start' | 'record' | 'addMore';

/** Full-screen Navimow-style guided mapping wizard using the dual single-axis joysticks. */
@Component({
  selector: 'irb-mapping-wizard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MapCanvas, DualJoystick],
  host: {
    class: 'block h-dvh w-full overflow-hidden',
    '(window:resize)': 'onResize()',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  template: `
    <div class="irb-grid-bg relative h-dvh w-full overflow-hidden">
      <!-- Live blueprint map background -->
      <div class="absolute inset-0">
        <irb-map-canvas
          [fillHeight]="true"
          [workAreas]="canvasAreas()"
          [noGoZones]="canvasNoGos()"
          [channels]="canvasChannels()"
          [livePath]="livePoints()"
          [pose]="canvasPose()"
        />
      </div>

      @if (step() === 'start') {
        <div class="relative z-20 flex h-full flex-col items-center justify-center p-4">
          <div class="irb-card flex w-full max-w-sm flex-col gap-4 p-5 shadow-xl">
            <div class="flex items-center justify-between">
              <h1 class="m-0 font-display text-xl font-bold text-irb-text">Create Map</h1>
              <a
                routerLink="/map"
                aria-label="Close wizard"
                class="irb-icon-btn h-10 w-10 min-w-10 min-h-10 rounded-full no-underline"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  class="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 6l12 12M18 6L6 18" />
                </svg>
              </a>
            </div>

            <div class="flex flex-col gap-2 rounded-2xl bg-irb-subtle p-3 text-xs">
              <div class="flex items-center justify-between">
                <span class="text-irb-muted">Active robot</span>
                <span class="font-semibold text-irb-text">{{ session.activeRobot()?.name ?? 'None' }}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-irb-muted">Connection</span>
                <span class="font-semibold" [class.text-irb-ok]="link.mode() !== 'offline'">{{ link.mode() }}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-irb-muted">Recording speed cap</span>
                <span class="font-semibold text-irb-text tabular-nums"
                  >{{ session.effectiveMaxRecordSpeed() }} mm/s</span
                >
              </div>
            </div>

            <p class="m-0 text-xs text-irb-muted">
              Place your Roomba on its dock before starting so the dock becomes origin <code>(0, 0)</code>.
            </p>

            <div class="flex flex-col gap-1">
              <label for="wizard-map-name" class="text-xs font-semibold text-irb-text">Map name</label>
              <input
                id="wizard-map-name"
                type="text"
                [(ngModel)]="itemName"
                placeholder="e.g. Ground floor"
                class="min-h-12 rounded-xl border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
              />
            </div>

            <button type="button" class="irb-btn-primary w-full" (click)="beginMapping()">Start Mapping</button>
          </div>
        </div>
      } @else if (step() === 'record') {
        <!-- Top recording overlay bar -->
        <div
          class="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]"
        >
          <div
            class="pointer-events-auto flex items-center gap-2 rounded-full bg-irb-ok-soft px-3.5 py-2 text-xs font-bold text-irb-ok shadow-sm"
          >
            <span class="h-2 w-2 rounded-full bg-irb-ok"></span>
            <span>Mapping · {{ recKind() }}</span>
            <span class="text-irb-text tabular-nums">({{ livePoints().length }})</span>
          </div>

          <div
            class="hidden max-w-md rounded-full bg-white/88 px-4 py-2 text-center text-xs font-semibold text-irb-text shadow-sm backdrop-blur-md md:block dark:bg-slate-800/88"
          >
            Drive along the edge and return to start to close the {{ recKind() }}
          </div>

          <div class="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              aria-label="Cancel recording"
              class="irb-icon-btn is-dark h-11 w-11 min-w-11 min-h-11 rounded-full"
              (click)="cancelRecording()"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                class="h-5 w-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
              >
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Bottom controls: Dual joysticks + center Eraser & Done -->
        <div
          class="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col gap-3 px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-10"
        >
          <div class="pointer-events-auto mx-auto flex items-center gap-2">
            <input
              type="text"
              aria-label="Name for recorded shape"
              [(ngModel)]="itemName"
              [placeholder]="'Name for ' + recKind()"
              class="min-h-11 w-40 rounded-full border border-irb-border bg-irb-panel/92 px-3.5 text-xs font-medium text-irb-text shadow-sm backdrop-blur-md"
            />
            <button
              type="button"
              class="irb-touch min-h-11 cursor-pointer rounded-full border-0 bg-irb-charcoal px-4 text-xs font-bold text-white shadow-md active:bg-amber-600"
              (pointerdown)="setErase(true)"
              (pointerup)="setErase(false)"
              (pointercancel)="setErase(false)"
            >
              Hold Eraser
            </button>
            <button
              type="button"
              class="irb-btn-primary min-h-11 rounded-full px-5 text-xs"
              [disabled]="!closable() && livePoints().length < 3"
              (click)="finishRecording()"
            >
              Done
            </button>
          </div>

          <div class="pointer-events-auto mx-auto w-full max-w-5xl">
            <irb-dual-joystick
              [size]="joystickSize()"
              (vectorChange)="onStickChange($event)"
              (emergencyStop)="cancelRecording()"
            />
          </div>
        </div>
      } @else {
        <!-- Add more / Save & Dock overlay (matches design 5.jpg) -->
        <div
          class="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))]"
        >
          <div
            class="pointer-events-auto rounded-full bg-irb-panel/92 px-4 py-2 text-xs font-semibold text-irb-text shadow-sm backdrop-blur-md"
          >
            Tap Save &amp; Dock when finished, or record another zone.
          </div>
          <a
            routerLink="/map"
            aria-label="Exit to maps"
            class="irb-icon-btn pointer-events-auto h-11 w-11 min-w-11 min-h-11 rounded-full no-underline"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="h-5 w-5"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
            >
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </a>
        </div>

        <div class="fixed right-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-20 flex w-48 flex-col gap-2.5">
          <button type="button" class="irb-btn-primary w-full shadow-lg" (click)="saveAndDock()">
            Save &amp; Dock
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="startRecording('boundary')">
            + Boundary
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="startRecording('nogo')">
            + Off-limit island
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="startRecording('channel')">
            + Channel
          </button>
        </div>
      }
    </div>
  `,
})
export class MappingWizardPage implements OnInit, OnDestroy {
  private readonly dispatcher = inject(Dispatcher);
  private readonly link = inject(RobotLink);
  private readonly wakeLock = inject(WakeLockService);
  private readonly settings = inject(AppSettingsStore);
  protected readonly session = inject(ActiveRobotSession);
  protected readonly mapsStore = inject(MapsStore);
  private readonly subs = new Subscription();

  protected readonly step = signal<WizardStep>('start');
  protected readonly recKind = signal<'boundary' | 'nogo' | 'channel'>('boundary');
  protected readonly livePoints = signal<GeoPoint[]>([]);
  protected readonly closable = computed(() => this.link.latestTelemetry()?.recording?.closable ?? false);
  protected readonly joystickSize = signal(this.computeJoystickSize());
  protected itemName = '';

  private driveTimer?: ReturnType<typeof setInterval>;
  private lastVec: DualStickInput = { throttle: 0, turn: 0, active: false };

  protected readonly canvasAreas = computed(() =>
    (this.mapsStore.selected()?.workAreas ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      polygon: a.polygon,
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
    if (this.settings.keepScreenAwake()) {
      void this.wakeLock.acquire();
    }

    this.subs.add(
      this.link.recordedPoints.subscribe((ev) => {
        this.livePoints.update((cur) => [...cur.slice(0, ev.from), ...ev.pts]);
      }),
    );
    this.subs.add(
      this.link.recordingClosed.subscribe((ev) => {
        const map = this.mapsStore.selected();
        if (!map) return;
        const name = this.itemName.trim() || `${ev.kind} ${Date.now() % 1000}`;
        if (ev.kind === 'boundary') {
          this.dispatcher.dispatch(
            mapsPageEvents.addWorkArea({
              mapId: map.id,
              req: { name, polygon: ev.poly, source: 'Driven', cleanByDefault: true },
            }),
          );
        } else if (ev.kind === 'nogo') {
          this.dispatcher.dispatch(
            mapsPageEvents.addNoGoZone({
              mapId: map.id,
              req: { name, polygon: ev.poly, source: 'Driven' },
            }),
          );
        } else if (ev.kind === 'channel') {
          this.dispatcher.dispatch(
            mapsPageEvents.addChannel({
              mapId: map.id,
              req: { name, polyline: ev.poly, widthMm: 400 },
            }),
          );
        }
        this.itemName = '';
        this.livePoints.set([]);
        this.step.set('addMore');
      }),
    );
  }

  ngOnDestroy(): void {
    this.stopDrive();
    this.subs.unsubscribe();
    void this.wakeLock.release();
  }

  protected onResize(): void {
    this.joystickSize.set(this.computeJoystickSize());
  }

  protected onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.stopDrive();
      this.link.sendDrive(0, 0);
    }
  }

  protected beginMapping(): void {
    const robot = this.session.activeRobot();
    if (robot) {
      this.session.reconnectNow();
      if (!this.mapsStore.selected()) {
        this.dispatcher.dispatch(
          mapsPageEvents.createSubmitted({
            robotId: robot.id,
            name: this.itemName.trim() || 'Home map',
          }),
        );
      }
    }
    this.link.sendMapping('map.start');
    this.itemName = '';
    this.startRecording('boundary');
  }

  protected startRecording(kind: 'boundary' | 'nogo' | 'channel'): void {
    this.recKind.set(kind);
    this.livePoints.set([]);
    this.step.set('record');
    this.link.sendMapping('rec.start', kind);
  }

  protected setErase(on: boolean): void {
    this.link.sendMapping('rec.erase', null, on);
  }

  protected finishRecording(): void {
    this.stopDrive();
    this.link.sendMapping('rec.done');
  }

  protected cancelRecording(): void {
    this.stopDrive();
    this.link.sendMapping('rec.cancel');
    this.livePoints.set([]);
    this.step.set('addMore');
  }

  protected saveAndDock(): void {
    this.stopDrive();
    this.link.sendDock();
    this.step.set('start');
  }

  protected onStickChange(vector: DualStickInput): void {
    this.lastVec = vector;
    if (vector.active) {
      if (!this.driveTimer) {
        this.driveTimer = setInterval(() => this.emitDrive(), 50);
      }
      this.emitDrive();
    } else {
      this.stopDrive();
      this.link.sendDrive(0, 0);
    }
  }

  private stopDrive(): void {
    if (this.driveTimer) {
      clearInterval(this.driveTimer);
      this.driveTimer = undefined;
    }
  }

  private emitDrive(): void {
    const mixed = mixDualStickDrive(this.lastVec, {
      maxSpeedMmPerSec: this.session.effectiveMaxRecordSpeed(),
      turnGain: this.settings.turnGain(),
      deadzone: this.settings.joystickDeadzone(),
    });
    this.link.sendDrive(mixed.left, mixed.right);
  }

  private computeJoystickSize(): number {
    if (typeof window === 'undefined') {
      return 164;
    }
    return window.innerWidth < 460 ? 140 : 168;
  }
}
