import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Dispatcher, Events } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { Subscription } from 'rxjs';
import { LandscapeStage } from '../../../core/device/landscape-stage';
import { WakeLockService } from '../../../core/device/wake-lock';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { GeoPoint } from '../../../core/robot-link/robot-link.models';
import { DualStickInput, mixDualStickDrive } from '../../../shared/joystick/drive-mixer';
import { DualJoystick } from '../../../shared/joystick/dual-joystick';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsApiEvents, mapsPageEvents } from '../../maps/data-access/maps.events';
import { AppSettingsStore } from '../../settings/data-access/app-settings-store';
import {
  RECORD_SAMPLE_STEP_MM,
  RecordingKind,
  ZONE_CLOSE_RADIUS_MM,
  evaluateRecordingStatus,
  finalizeRecordedPolygon,
  simplifyDouglasPeucker,
} from '../recording-geometry';

type WizardStep = 'start' | 'record' | 'addMore';

interface ZoneTypeOption {
  kind: RecordingKind;
  label: string;
  description: string;
}

const ZONE_TYPE_OPTIONS: readonly ZoneTypeOption[] = [
  { kind: 'boundary', label: 'Cleaning zone', description: 'Drive around a room edge' },
  { kind: 'nogo', label: 'Forbidden area', description: 'Drive around an area to avoid' },
  { kind: 'channel', label: 'Path', description: 'Just drive to connect zones' },
];

const STALE_POSE_IGNORE_MS = 250;
const REC_DONE_FALLBACK_MS = 1500;

/**
 * Full-screen Navimow-style guided zone creation wizard using the dual single-axis joysticks.
 * Only the driving step is landscape on an upright phone (see LandscapeStage): the form before it needs the keyboard,
 * and the phone always shows that upright.
 */
@Component({
  selector: 'irb-mapping-wizard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MapCanvas, DualJoystick],
  host: {
    class: 'block h-full w-full overflow-hidden',
    '(window:resize)': 'onResize()',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  template: `
    <div class="irb-grid-bg relative h-full w-full overflow-hidden">
      <!-- Live blueprint map background -->
      <div class="absolute inset-0">
        <irb-map-canvas
          [fillHeight]="true"
          [workAreas]="canvasAreas()"
          [noGoZones]="canvasNoGos()"
          [channels]="canvasChannels()"
          [livePath]="step() === 'record' ? recordingStatus().displayPoints : []"
          [livePathClosable]="step() === 'record' && recordingStatus().canSave"
          [livePathCloseRadiusMm]="step() === 'record' && recKind() !== 'channel' ? zoneCloseRadiusMm : 0"
          [followPose]="step() === 'record'"
          [pose]="canvasPose()"
        />
      </div>

      @if (step() === 'start') {
        <div class="relative z-20 flex h-full flex-col items-center overflow-y-auto p-4">
          <div class="irb-card my-auto flex w-full max-w-sm flex-col gap-4 p-5 shadow-xl">
            <div class="flex items-center justify-between">
              <h1 class="m-0 font-display text-xl font-bold text-irb-text">Create Zone</h1>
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
                <span class="text-irb-muted">Map</span>
                <span class="font-semibold text-irb-text">{{ mapsStore.selected()?.name ?? 'New map' }}</span>
              </div>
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

            @if (existingZoneCount() === 0) {
              <p class="m-0 text-xs text-irb-muted">
                Place your Roomba on its dock before starting so the dock becomes origin <code>(0, 0)</code>.
              </p>
            }

            <div class="flex flex-col gap-2" role="radiogroup" aria-label="Zone type">
              @for (opt of zoneTypeOptions; track opt.kind) {
                <button
                  type="button"
                  role="radio"
                  [attr.aria-checked]="recKind() === opt.kind"
                  class="irb-touch flex min-h-12 cursor-pointer flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors"
                  [class.border-irb-accent]="recKind() === opt.kind"
                  [class.bg-irb-accent-soft]="recKind() === opt.kind"
                  [class.border-irb-border]="recKind() !== opt.kind"
                  [class.bg-irb-panel]="recKind() !== opt.kind"
                  (click)="recKind.set(opt.kind)"
                >
                  <span
                    class="text-sm font-bold"
                    [class.text-irb-accent]="recKind() === opt.kind"
                    [class.text-irb-text]="recKind() !== opt.kind"
                  >
                    {{ opt.label }}
                  </span>
                  <span class="text-xs text-irb-muted">{{ opt.description }}</span>
                </button>
              }
            </div>

            <div class="flex flex-col gap-1">
              <label for="wizard-zone-name" class="text-xs font-semibold text-irb-text">Zone name</label>
              <input
                id="wizard-zone-name"
                type="text"
                [(ngModel)]="zoneName"
                [placeholder]="zoneNamePlaceholder()"
                class="min-h-12 rounded-xl border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
              />
            </div>

            <button type="button" class="irb-btn-primary w-full" (click)="beginMapping()">
              {{ recKind() === 'channel' ? 'Start Driving Path' : 'Start Mapping' }}
            </button>
          </div>
        </div>
      } @else if (step() === 'record') {
        <!-- Top recording overlay bar with always-visible guidance / almost-closed banner -->
        <div
          class="pointer-events-none fixed inset-x-0 top-0 z-20 pt-[calc(0.75rem+var(--irb-safe-top))] pr-[calc(0.75rem+var(--irb-safe-right))] pl-[calc(0.75rem+var(--irb-safe-left))]"
        >
          <div class="flex items-center justify-between gap-2">
            <div
              class="pointer-events-auto flex shrink-0 items-center gap-2 rounded-full bg-irb-ok-soft px-3.5 py-2 text-xs font-bold text-irb-ok shadow-sm"
            >
              <span class="h-2 w-2 rounded-full bg-irb-ok"></span>
              <span>{{ recKindLabel() }}</span>
              <span class="text-irb-text tabular-nums">({{ recordingStatus().displayPoints.length }})</span>
            </div>

            <div
              role="status"
              aria-live="polite"
              class="pointer-events-none min-w-0 rounded-2xl px-4 py-2 text-center text-xs font-semibold shadow-sm backdrop-blur-md transition-colors"
              [class.bg-irb-ok]="recordingStatus().canSave"
              [class.text-white]="recordingStatus().canSave"
              [class.shadow-lg]="recordingStatus().canSave"
              [class.bg-irb-panel/92]="!recordingStatus().canSave"
              [class.text-irb-text]="!recordingStatus().canSave"
            >
              {{ recordingStatus().hint }}
            </div>

            <div class="pointer-events-auto flex shrink-0 items-center gap-2">
              <button
                type="button"
                class="irb-touch min-h-12 cursor-pointer rounded-full border border-irb-border bg-irb-panel/92 px-3.5 text-xs font-semibold text-irb-text shadow-sm backdrop-blur-md"
                (click)="restartRecording()"
              >
                Reset start
              </button>
              <button
                type="button"
                aria-label="Cancel recording"
                class="irb-icon-btn is-dark h-12 w-12 rounded-full"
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
        </div>

        <!-- The sticks sit in the bottom corners; the save button fits between them -->
        <div
          class="pointer-events-none fixed inset-x-0 bottom-0 z-20 pr-[calc(1.5rem+var(--irb-safe-right))] pb-[calc(1.5rem+var(--irb-safe-bottom))] pl-[calc(1.5rem+var(--irb-safe-left))]"
        >
          <div class="pointer-events-auto mx-auto w-full max-w-5xl">
            <irb-dual-joystick
              [size]="joystickSize()"
              (vectorChange)="onStickChange($event)"
              (emergencyStop)="cancelRecording()"
            />
          </div>
        </div>
        <div
          class="pointer-events-none fixed inset-x-0 bottom-[calc(1.5rem+var(--irb-safe-bottom))] z-20 flex justify-center"
        >
          <button
            type="button"
            class="irb-touch pointer-events-auto min-h-12 cursor-pointer rounded-full border-0 px-6 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50"
            [class.bg-irb-ok]="recordingStatus().canSave && !savingZone()"
            [class.text-white]="recordingStatus().canSave && !savingZone()"
            [class.shadow-lg]="recordingStatus().canSave && !savingZone()"
            [class.bg-irb-charcoal]="!recordingStatus().canSave || savingZone()"
            [class.text-white]="!recordingStatus().canSave || savingZone()"
            [disabled]="!recordingStatus().canSave || savingZone()"
            (click)="finishRecording()"
          >
            {{ saveButtonLabel() }}
          </button>
        </div>
      } @else {
        <!-- Add more / Save & Dock overlay -->
        <div
          class="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))]"
        >
          <div
            class="pointer-events-auto rounded-full bg-irb-panel/92 px-4 py-2 text-xs font-semibold text-irb-text shadow-sm backdrop-blur-md"
          >
            Tap Save &amp; Dock when finished, or add another zone.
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

        <div
          class="fixed right-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-20 grid w-52 gap-2.5 [@media(max-height:480px)]:w-[27rem] [@media(max-height:480px)]:grid-cols-2"
        >
          <button type="button" class="irb-btn-primary w-full shadow-lg" (click)="saveAndDock()">
            Save &amp; Dock
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="openCreateZone()">
            + Add another zone
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="openCreateZone('boundary')">
            + Cleaning zone
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="openCreateZone('nogo')">
            + Forbidden area
          </button>
          <button type="button" class="irb-btn-charcoal w-full text-sm shadow-lg" (click)="openCreateZone('channel')">
            + Path
          </button>
        </div>
      }
    </div>
  `,
})
export class MappingWizardPage implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly events = inject(Events);
  private readonly dispatcher = inject(Dispatcher);
  private readonly messages = inject(MessageService);
  private readonly link = inject(RobotLink);
  private readonly wakeLock = inject(WakeLockService);
  private readonly settings = inject(AppSettingsStore);
  private readonly stage = inject(LandscapeStage);
  protected readonly session = inject(ActiveRobotSession);
  protected readonly mapsStore = inject(MapsStore);
  private readonly subs = new Subscription();

  protected readonly zoneTypeOptions = ZONE_TYPE_OPTIONS;
  protected readonly zoneCloseRadiusMm = ZONE_CLOSE_RADIUS_MM;
  protected readonly step = signal<WizardStep>('start');
  protected readonly recKind = signal<RecordingKind>('boundary');
  protected readonly robotRecordedPoints = signal<GeoPoint[]>([]);
  protected readonly telemetryPoints = signal<GeoPoint[]>([]);
  protected readonly savingZone = signal(false);
  protected readonly joystickSize = computed(() => this.computeJoystickSize());
  protected zoneName = '';
  private readonly viewport = signal(this.readViewport());

  private driveTimer?: ReturnType<typeof setInterval>;
  private recDoneFallbackTimer?: ReturnType<typeof setTimeout>;
  private lastVec: DualStickInput = { throttle: 0, turn: 0, active: false };
  private mapStartAtMs = 0;
  private lastSeenError: string | null = null;
  private requestedMapId: string | null = null;
  private awaitingApiSave = false;
  private pendingSaveName = '';

  protected readonly existingZoneCount = computed(() => {
    const map = this.mapsStore.selected();
    if (!map) {
      return 0;
    }
    return map.workAreas.length + map.noGoZones.length + map.channels.length;
  });

  protected readonly livePoints = computed(() =>
    this.robotRecordedPoints().length > 0 ? this.robotRecordedPoints() : this.telemetryPoints(),
  );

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

  protected readonly recordingStatus = computed(() =>
    evaluateRecordingStatus(this.recKind(), this.livePoints(), this.canvasPose()),
  );

  protected readonly recKindLabel = computed(() => {
    switch (this.recKind()) {
      case 'nogo':
        return 'Forbidden area';
      case 'channel':
        return 'Path';
      default:
        return 'Cleaning zone';
    }
  });

  protected readonly zoneNamePlaceholder = computed(() => {
    switch (this.recKind()) {
      case 'nogo':
        return 'e.g. Pet bowls';
      case 'channel':
        return 'e.g. Hallway path';
      default:
        return 'e.g. Living room';
    }
  });

  protected readonly saveButtonLabel = computed(() => {
    switch (this.recKind()) {
      case 'nogo':
        return 'Create & Save Forbidden Area';
      case 'channel':
        return 'Create & Save Path';
      default:
        return 'Create & Save Zone';
    }
  });

  constructor() {
    effect(() => this.stage.setLandscapePage(this.step() === 'record'));

    this.lastSeenError = this.link.lastError();
    effect(() => {
      const err = this.link.lastError();
      if (err && err !== this.lastSeenError) {
        this.lastSeenError = err;
        if (this.savingZone() && !this.awaitingApiSave) {
          this.clearRecDoneFallback();
          this.savingZone.set(false);
          this.messages.add({ severity: 'error', summary: 'Could not save zone', detail: err });
        }
      }
    });

    effect(() => {
      if (this.requestedMapId) {
        return;
      }
      const maps = this.mapsStore.maps();
      if (!this.mapsStore.selected() && maps.length > 0) {
        const activeMapId = this.session.activeRobot()?.activeMapId;
        const preferred = maps.find((m) => m.id === activeMapId) ?? maps[0];
        this.dispatcher.dispatch(mapsPageEvents.detailRequested(preferred.id));
      }
    });
  }

  ngOnInit(): void {
    const mapId = this.route.snapshot.queryParamMap.get('mapId');
    this.requestedMapId = mapId;
    if (mapId && this.mapsStore.selected()?.id !== mapId) {
      this.dispatcher.dispatch(mapsPageEvents.detailRequested(mapId));
    } else if (!this.mapsStore.selected() && this.mapsStore.maps().length === 0) {
      this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
    }

    if (this.settings.keepScreenAwake()) {
      void this.wakeLock.acquire();
    }

    this.subs.add(
      this.events.on(mapsApiEvents.detailLoaded).subscribe(() => {
        if (!this.awaitingApiSave) {
          return;
        }
        this.awaitingApiSave = false;
        this.clearRecDoneFallback();
        this.messages.add({
          severity: 'success',
          summary: `${this.pendingSaveName} saved`,
          detail: 'Added to your map.',
        });
        this.pendingSaveName = '';
        this.zoneName = '';
        this.robotRecordedPoints.set([]);
        this.telemetryPoints.set([]);
        this.savingZone.set(false);
        this.step.set('addMore');
      }),
    );

    this.subs.add(
      this.events.on(mapsApiEvents.failed).subscribe(() => {
        if (!this.awaitingApiSave) {
          return;
        }
        this.awaitingApiSave = false;
        this.pendingSaveName = '';
        this.clearRecDoneFallback();
        this.savingZone.set(false);
      }),
    );

    this.subs.add(
      this.link.recordedPoints.subscribe((ev) => {
        if (this.step() !== 'record') {
          return;
        }
        this.robotRecordedPoints.update((cur) => [...cur.slice(0, ev.from), ...ev.pts]);
      }),
    );

    this.subs.add(
      this.link.telemetry.subscribe((t) => {
        if (this.step() !== 'record') {
          return;
        }
        // Ignore stale pre-reset poses briefly right after map.start unless recording is already active.
        if (t.recording === null && this.mapStartAtMs > 0 && Date.now() - this.mapStartAtMs < STALE_POSE_IGNORE_MS) {
          return;
        }
        this.telemetryPoints.update((cur) => {
          const prev = cur[cur.length - 1];
          if (prev && Math.hypot(t.x - prev.x, t.y - prev.y) < RECORD_SAMPLE_STEP_MM) {
            return cur;
          }
          return [...cur, { x: t.x, y: t.y }];
        });
      }),
    );

    this.subs.add(
      this.link.recordingClosed.subscribe((ev) => {
        this.clearRecDoneFallback();
        const kind: RecordingKind = ev.kind === 'nogo' || ev.kind === 'channel' ? ev.kind : 'boundary';
        this.saveRecordedShape(kind, ev.poly);
      }),
    );
  }

  ngOnDestroy(): void {
    this.stopDrive();
    if (this.step() === 'record') {
      // Without this the robot keeps recording: it then refuses updates and never goes to sleep.
      this.link.sendDrive(0, 0);
      void this.link.sendMapping('rec.cancel');
    }
    this.stage.setLandscapePage(false);
    this.clearRecDoneFallback();
    this.subs.unsubscribe();
    void this.wakeLock.release();
  }

  protected onResize(): void {
    this.viewport.set(this.readViewport());
  }

  protected onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.stopDrive();
      this.link.sendDrive(0, 0);
    }
  }

  protected openCreateZone(kind?: RecordingKind): void {
    if (kind) {
      this.recKind.set(kind);
    }
    this.zoneName = '';
    this.step.set('start');
  }

  protected async beginMapping(): Promise<void> {
    const robot = this.session.activeRobot();
    const shouldResetPose = !this.mapsStore.selected() || this.existingZoneCount() === 0;
    if (robot) {
      if (this.link.mode() === 'offline') {
        this.session.reconnectNow();
      }
      if (!this.mapsStore.selected()) {
        this.dispatcher.dispatch(
          mapsPageEvents.createSubmitted({
            robotId: robot.id,
            name: 'Home map',
          }),
        );
      }
    }
    if (shouldResetPose) {
      this.mapStartAtMs = Date.now();
      await this.link.sendMapping('map.start');
    } else {
      this.mapStartAtMs = 0;
    }
    await this.startRecording(this.recKind());
  }

  protected async startRecording(kind: RecordingKind): Promise<void> {
    this.clearRecDoneFallback();
    this.awaitingApiSave = false;
    this.recKind.set(kind);
    this.robotRecordedPoints.set([]);
    this.telemetryPoints.set([]);
    this.savingZone.set(false);
    this.step.set('record');
    await this.link.sendMapping('rec.start', kind);
  }

  protected async restartRecording(): Promise<void> {
    this.stopDrive();
    this.link.sendDrive(0, 0);
    await this.startRecording(this.recKind());
  }

  protected async finishRecording(): Promise<void> {
    if (this.savingZone()) {
      return;
    }
    this.stopDrive();
    this.link.sendDrive(0, 0);
    this.savingZone.set(true);

    const robotIsRecording = Boolean(this.link.latestTelemetry()?.recording) || this.robotRecordedPoints().length > 0;
    if (robotIsRecording) {
      this.lastSeenError = this.link.lastError();
      this.clearRecDoneFallback();
      this.recDoneFallbackTimer = setTimeout(() => {
        this.recDoneFallbackTimer = undefined;
        if (this.savingZone() && !this.awaitingApiSave) {
          this.saveRecordedShape(this.recKind(), this.buildLocalGeometry());
        }
      }, REC_DONE_FALLBACK_MS);
      await this.link.sendMapping('rec.done');
      return;
    }

    this.saveRecordedShape(this.recKind(), this.buildLocalGeometry());
  }

  protected cancelRecording(): void {
    this.stopDrive();
    this.clearRecDoneFallback();
    this.awaitingApiSave = false;
    this.pendingSaveName = '';
    void this.link.sendMapping('rec.cancel');
    this.robotRecordedPoints.set([]);
    this.telemetryPoints.set([]);
    this.savingZone.set(false);
    this.step.set('addMore');
  }

  protected saveAndDock(): void {
    this.stopDrive();
    this.clearRecDoneFallback();
    this.link.sendDock();
    this.zoneName = '';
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

  private buildLocalGeometry(): GeoPoint[] {
    const pts = this.recordingStatus().displayPoints;
    return this.recKind() === 'channel' ? simplifyDouglasPeucker(pts) : finalizeRecordedPolygon(pts);
  }

  private saveRecordedShape(kind: RecordingKind, poly: GeoPoint[]): void {
    const map = this.mapsStore.selected();
    if (!map) {
      this.savingZone.set(false);
      this.messages.add({
        severity: 'error',
        summary: 'Could not save zone',
        detail: 'No active map is selected yet. Please try again in a moment.',
      });
      return;
    }

    const customName = this.zoneName.trim();
    const geometry = kind === 'channel' ? poly : finalizeRecordedPolygon(poly);
    let name: string;

    this.awaitingApiSave = true;
    if (kind === 'boundary') {
      name = customName || `Zone ${map.workAreas.length + 1}`;
      this.pendingSaveName = name;
      this.dispatcher.dispatch(
        mapsPageEvents.addWorkArea({
          mapId: map.id,
          req: { name, polygon: geometry, source: 'Driven', cleanByDefault: true },
        }),
      );
    } else if (kind === 'nogo') {
      name = customName || `Forbidden area ${map.noGoZones.length + 1}`;
      this.pendingSaveName = name;
      this.dispatcher.dispatch(
        mapsPageEvents.addNoGoZone({
          mapId: map.id,
          req: { name, polygon: geometry, source: 'Driven' },
        }),
      );
    } else {
      name = customName || `Path ${map.channels.length + 1}`;
      this.pendingSaveName = name;
      this.dispatcher.dispatch(
        mapsPageEvents.addChannel({
          mapId: map.id,
          req: { name, polyline: geometry, widthMm: 400 },
        }),
      );
    }
  }

  private clearRecDoneFallback(): void {
    if (this.recDoneFallbackTimer) {
      clearTimeout(this.recDoneFallbackTimer);
      this.recDoneFallbackTimer = undefined;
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
    const { width, height } = this.viewport();
    const [pageWidth, pageHeight] = this.stage.rotated() ? [height, width] : [width, height];
    return pageWidth < 460 ? 140 : pageHeight < 520 ? 156 : 168;
  }

  private readViewport(): { width: number; height: number } {
    return { width: window.innerWidth, height: window.innerHeight };
  }
}
