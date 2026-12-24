import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { LandscapeStage } from '../../../core/device/landscape-stage';
import { WakeLockService } from '../../../core/device/wake-lock';
import { RobotSwitcherSheet } from '../../../core/layout/robot-switcher-sheet';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { GeoPoint } from '../../../core/robot-link/robot-link.models';
import { DualStickInput, mixDualStickDrive } from '../../../shared/joystick/drive-mixer';
import { DualJoystick } from '../../../shared/joystick/dual-joystick';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { robotsPageEvents } from '../../robots/data-access/robots.events';
import { AppSettingsStore } from '../../settings/data-access/app-settings-store';

/**
 * Full-screen Navimow-style dual single-axis remote controller.
 * - Left stick (vertical): Front / Back throttle & proportional speed
 * - Right stick (horizontal): Left / Right steering (zero-turn when centered)
 * Always landscape: on an upright phone the shell turns the page (see LandscapeStage).
 * Direct pairing token and driving sensitivity live in /settings.
 */
@Component({
  selector: 'irb-remote-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MapCanvas, DualJoystick, RobotSwitcherSheet],
  host: {
    class: 'block h-full w-full overflow-hidden',
    '(window:resize)': 'onResize()',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  template: `
    <div class="irb-grid-bg @container relative h-full w-full overflow-hidden">
      <!-- Background live map & robot pose -->
      <div class="absolute inset-0">
        <irb-map-canvas
          [fillHeight]="true"
          [workAreas]="canvasAreas()"
          [noGoZones]="canvasNoGos()"
          [channels]="canvasChannels()"
          [trail]="driveTrail()"
          [pose]="canvasPose()"
        />
      </div>

      <!-- Top floating control bar -->
      <div
        class="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 pt-[calc(0.75rem+var(--irb-safe-top))] pr-[calc(0.75rem+var(--irb-safe-right))] pl-[calc(0.75rem+var(--irb-safe-left))]"
      >
        <div class="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            aria-label="Close remote"
            class="irb-icon-btn is-dark h-12 w-12 rounded-full"
            (click)="closeRemote()"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="h-5 w-5"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
            >
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          <button
            type="button"
            class="irb-touch flex cursor-pointer items-center gap-2 rounded-full border-0 bg-white/85 px-3.5 text-xs font-semibold text-irb-text shadow-sm backdrop-blur-md dark:bg-slate-800/85"
            (click)="switcherOpen.set(true)"
          >
            <span
              class="h-2.5 w-2.5 rounded-full"
              [class.bg-irb-ok]="link.mode() === 'direct'"
              [class.bg-amber-500]="link.mode() === 'relay'"
              [class.bg-slate-400]="link.mode() === 'offline'"
            ></span>
            <span>{{ linkLabel() }}</span>
            <span class="hidden text-irb-muted @2xl:inline">· {{ session.activeRobot()?.name ?? 'No robot' }}</span>
          </button>
        </div>

        <!-- Center live speed & safety readout -->
        <div class="pointer-events-auto flex items-center gap-2">
          <div
            class="flex items-center gap-2.5 rounded-full bg-white/88 px-3.5 py-2 shadow-sm backdrop-blur-md dark:bg-slate-800/88"
          >
            <div class="flex flex-col">
              <span class="text-[11px] leading-none font-bold text-irb-text tabular-nums">
                {{ speedMmPerSec() }} mm/s
              </span>
              <div class="mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  class="h-full rounded-full bg-irb-accent transition-all duration-75"
                  [style.width.%]="speedPercent()"
                ></div>
              </div>
            </div>
            <span class="h-5 w-px bg-irb-border"></span>
            <span class="text-xs font-semibold text-irb-text tabular-nums">{{ batteryPercent() }}%</span>
          </div>

          @if (safetyAlert(); as alert) {
            <span class="rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-md">
              {{ alert }}
            </span>
          }
        </div>

        <div class="pointer-events-auto flex items-center gap-2">
          <a
            routerLink="/settings"
            aria-label="Open settings"
            class="irb-icon-btn is-dark h-12 w-12 rounded-full no-underline"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="h-5 w-5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <circle cx="12" cy="12" r="3" />
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
              />
            </svg>
          </a>

          <button
            type="button"
            aria-label="Send robot to dock"
            class="irb-icon-btn is-dark h-12 w-12 rounded-full"
            (click)="dock()"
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
                d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z"
              />
            </svg>
          </button>

          <button
            type="button"
            class="irb-touch cursor-pointer rounded-full border-0 bg-red-600 px-5 text-xs font-extrabold tracking-wide text-white shadow-lg transition-transform active:scale-95"
            (pointerdown)="stop()"
            (click)="onStopClick($event)"
          >
            STOP
          </button>
        </div>
      </div>

      <!-- Dual single-axis joysticks in ergonomic thumb zones -->
      <div
        class="pointer-events-none fixed inset-x-0 bottom-0 z-10 pr-[calc(1.5rem+var(--irb-safe-right))] pb-[calc(1.5rem+var(--irb-safe-bottom))] pl-[calc(1.5rem+var(--irb-safe-left))]"
      >
        <div class="pointer-events-auto mx-auto w-full max-w-5xl">
          <irb-dual-joystick [size]="joystickSize()" (vectorChange)="onStickChange($event)" (emergencyStop)="stop()" />
        </div>
      </div>

      <irb-robot-switcher-sheet [open]="switcherOpen()" (closed)="switcherOpen.set(false)" />
    </div>
  `,
})
export class RemotePage implements OnInit, OnDestroy {
  private readonly dispatcher = inject(Dispatcher);
  private readonly router = inject(Router);
  private readonly wakeLock = inject(WakeLockService);
  private readonly mapsStore = inject(MapsStore);
  private readonly stage = inject(LandscapeStage);
  protected readonly settings = inject(AppSettingsStore);
  protected readonly session = inject(ActiveRobotSession);
  protected readonly link = inject(RobotLink);

  protected readonly switcherOpen = signal(false);
  private readonly sticks = viewChild.required(DualJoystick);
  private readonly viewport = signal(this.readViewport());
  protected readonly joystickSize = computed(() => this.computeJoystickSize());
  protected readonly speedMmPerSec = signal(0);
  protected readonly speedPercent = signal(0);
  protected readonly driveTrail = signal<GeoPoint[]>([]);

  private driveTimer?: ReturnType<typeof setInterval>;
  private lastVector: DualStickInput = { throttle: 0, turn: 0, active: false };

  protected readonly tele = computed(() => this.link.latestTelemetry());
  protected readonly batteryPercent = computed(() => this.tele()?.batteryPercent ?? 0);

  protected readonly linkLabel = computed(() => {
    switch (this.link.mode()) {
      case 'direct':
        return 'Direct';
      case 'relay':
        return 'Relay';
      default:
        return 'Offline';
    }
  });

  protected readonly safetyAlert = computed(() => {
    const t = this.tele();
    if (!t) return null;
    if (t.cliff > 0) return 'CLIFF';
    if (t.wheelDrop > 0) return 'DROP';
    if (t.bump > 0) return 'BUMP';
    return null;
  });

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
    const t = this.tele();
    return t ? { x: t.x, y: t.y, theta: t.theta } : null;
  });

  constructor() {
    effect(() => {
      const t = this.link.latestTelemetry();
      if (!t) return;
      this.driveTrail.update((cur) => {
        const prev = cur[cur.length - 1];
        if (prev && Math.hypot(t.x - prev.x, t.y - prev.y) < 30) {
          return cur;
        }
        const next = [...cur, { x: t.x, y: t.y }];
        return next.length > 300 ? next.slice(next.length - 300) : next;
      });
    });
  }

  ngOnInit(): void {
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 25 }));
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
    if (this.settings.keepScreenAwake()) {
      void this.wakeLock.acquire();
    }
  }

  ngOnDestroy(): void {
    this.stopDriveLoop();
    void this.wakeLock.release();
  }

  protected onResize(): void {
    this.viewport.set(this.readViewport());
  }

  protected onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.stopDriveLoop();
      this.speedMmPerSec.set(0);
      this.speedPercent.set(0);
      this.link.sendDrive(0, 0);
    }
  }

  protected onStickChange(vector: DualStickInput): void {
    this.lastVector = vector;
    if (vector.active) {
      this.startDriveLoop();
      this.emitDrive();
    } else {
      this.stopDriveLoop();
      this.speedMmPerSec.set(0);
      this.speedPercent.set(0);
      this.link.sendDrive(0, 0);
    }
  }

  /**
   * Runs as soon as a finger touches STOP. A click is not enough: phones do not send one while another finger
   * holds a stick, which is exactly when STOP is needed.
   */
  protected stop(): void {
    this.letGoOfSticks();
    this.link.sendStop();
  }

  /** Enter and screen readers send a click without a touch; after a touch the stop has already been sent. */
  protected onStopClick(event: MouseEvent): void {
    if (event.detail === 0) {
      this.stop();
    }
  }

  protected dock(): void {
    this.letGoOfSticks();
    this.link.sendDock();
  }

  protected closeRemote(): void {
    this.stopDriveLoop();
    this.link.sendDrive(0, 0);
    void this.router.navigateByUrl('/clean');
  }

  /** A finger that stays on a stick must not drive the robot again: it has to touch the stick anew. */
  private letGoOfSticks(): void {
    this.sticks().resetAll();
    this.stopDriveLoop();
    this.speedMmPerSec.set(0);
    this.speedPercent.set(0);
  }

  private startDriveLoop(): void {
    if (this.driveTimer) return;
    // 20 Hz drive stream while either stick is held (M5 deadman is 300 ms).
    this.driveTimer = setInterval(() => this.emitDrive(), 50);
  }

  private stopDriveLoop(): void {
    if (this.driveTimer) {
      clearInterval(this.driveTimer);
      this.driveTimer = undefined;
    }
  }

  private emitDrive(): void {
    const mixed = mixDualStickDrive(this.lastVector, {
      maxSpeedMmPerSec: this.session.effectiveMaxDriveSpeed(),
      turnGain: this.settings.turnGain(),
      deadzone: this.settings.joystickDeadzone(),
    });
    this.speedMmPerSec.set(Math.abs(mixed.linearSpeedMmPerSec));
    this.speedPercent.set(mixed.speedPercent);
    this.link.sendDrive(mixed.left, mixed.right);
  }

  private computeJoystickSize(): number {
    const { width, height } = this.viewport();
    const [pageWidth, pageHeight] = this.stage.rotated() ? [height, width] : [width, height];
    return pageWidth < 460 ? 152 : pageHeight < 520 ? 164 : 188;
  }

  private readViewport(): { width: number; height: number } {
    return { width: window.innerWidth, height: window.innerHeight };
  }
}
