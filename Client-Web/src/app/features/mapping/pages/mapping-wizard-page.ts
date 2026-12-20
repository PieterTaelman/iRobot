import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { Subscription } from 'rxjs';
import { WakeLockService } from '../../../core/device/wake-lock';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { GeoPoint } from '../../../core/robot-link/robot-link.models';
import { Joystick, JoystickVector } from '../../../shared/joystick/joystick';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { RobotsStore } from '../../robots/data-access/robots-store';
import { robotsPageEvents } from '../../robots/data-access/robots.events';

type WizardStep = 'start' | 'record' | 'addMore';

/** Navimow-style guided mapping wizard: boundary, off-limit island, channel, hold-to-erase. */
@Component({
  selector: 'irb-mapping-wizard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MapCanvas, Joystick],
  template: `
    <div class="mx-auto flex max-w-lg flex-col gap-3 p-4">
      <div class="flex items-center justify-between">
        <h1 class="font-display text-lg font-bold text-irb-text">Mapping Wizard</h1>
        <a routerLink="/map" class="irb-touch inline-flex items-center px-2 text-sm text-irb-muted no-underline">
          Back
        </a>
      </div>

      <irb-map-canvas
        [height]="220"
        [workAreas]="canvasAreas()"
        [noGoZones]="canvasNoGos()"
        [channels]="canvasChannels()"
        [livePath]="livePoints()"
        [pose]="canvasPose()"
      />

      @if (step() === 'start') {
        <p class="text-sm text-irb-muted">
          Place the robot on its dock, connect, and tap <strong>Create map</strong> to reset origin (0, 0).
        </p>
        <input
          type="text"
          [(ngModel)]="itemName"
          placeholder="Map name (e.g. Ground floor)"
          class="min-h-12 rounded-lg border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
        />
        <button
          type="button"
          class="irb-touch rounded-xl bg-irb-accent text-base font-bold text-white"
          (click)="beginMapping()"
        >
          Start Mapping
        </button>
      } @else if (step() === 'record') {
        <div class="flex items-center justify-between text-xs text-irb-muted">
          <span
            >Recording: <strong class="text-irb-text">{{ recKind() }}</strong> ({{ livePoints().length }} pts)</span
          >
          @if (closable()) {
            <span class="irb-chip is-ok">Closable</span>
          }
        </div>

        <input
          type="text"
          [(ngModel)]="itemName"
          [placeholder]="'Name for ' + recKind()"
          class="min-h-12 rounded-lg border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
        />

        <irb-joystick (vectorChange)="onJoystick($event)" />

        <div class="grid grid-cols-3 gap-2">
          <button
            type="button"
            class="irb-touch rounded-lg border border-amber-500/60 bg-irb-panel text-xs font-semibold text-amber-300"
            (pointerdown)="setErase(true)"
            (pointerup)="setErase(false)"
            (pointercancel)="setErase(false)"
          >
            Hold Eraser
          </button>
          <button
            type="button"
            class="irb-touch rounded-lg bg-emerald-600 text-xs font-bold text-white disabled:opacity-40"
            [disabled]="!closable() && livePoints().length < 3"
            (click)="finishRecording()"
          >
            Done
          </button>
          <button
            type="button"
            class="irb-touch rounded-lg border border-irb-border bg-irb-panel text-xs text-irb-muted"
            (click)="cancelRecording()"
          >
            Cancel
          </button>
        </div>
      } @else {
        <p class="text-sm text-irb-muted">Add another boundary, an off-limit island, a channel, or save &amp; dock.</p>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="irb-touch rounded-lg border border-emerald-500/60 bg-irb-panel text-sm font-semibold text-emerald-300"
            (click)="startRecording('boundary')"
          >
            + Boundary
          </button>
          <button
            type="button"
            class="irb-touch rounded-lg border border-red-500/60 bg-irb-panel text-sm font-semibold text-red-300"
            (click)="startRecording('nogo')"
          >
            + Off-limit island
          </button>
          <button
            type="button"
            class="irb-touch rounded-lg border border-amber-500/60 bg-irb-panel text-sm font-semibold text-amber-300"
            (click)="startRecording('channel')"
          >
            + Channel
          </button>
          <button
            type="button"
            class="irb-touch rounded-lg bg-irb-accent text-sm font-bold text-white"
            (click)="saveAndDock()"
          >
            Save &amp; Dock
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
  private readonly robotsStore = inject(RobotsStore);
  protected readonly mapsStore = inject(MapsStore);
  private readonly subs = new Subscription();

  protected readonly step = signal<WizardStep>('start');
  protected readonly recKind = signal<'boundary' | 'nogo' | 'channel'>('boundary');
  protected readonly livePoints = signal<GeoPoint[]>([]);
  protected readonly closable = computed(() => this.link.latestTelemetry()?.recording?.closable ?? false);
  protected itemName = '';

  private driveTimer?: ReturnType<typeof setInterval>;
  private lastVec: JoystickVector = { throttle: 0, turn: 0, active: false };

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
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 10 }));
    void this.wakeLock.acquire();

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

  protected beginMapping(): void {
    const robot = this.robotsStore.robots()[0];
    if (robot) {
      this.link.selectRobot(robot.id, robot.directHost, null);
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

  protected onJoystick(vector: JoystickVector): void {
    this.lastVec = vector;
    if (vector.active) {
      if (!this.driveTimer) {
        // Capped at 150 mm/s recording speed.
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
    const cap = 150;
    const left = Math.max(-cap, Math.min(cap, (this.lastVec.throttle + this.lastVec.turn * 0.6) * cap));
    const right = Math.max(-cap, Math.min(cap, (this.lastVec.throttle - this.lastVec.turn * 0.6) * cap));
    this.link.sendDrive(left, right);
  }
}
