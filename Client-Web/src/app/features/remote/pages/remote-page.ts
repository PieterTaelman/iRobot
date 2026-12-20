import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Dispatcher } from '@ngrx/signals/events';
import { WakeLockService } from '../../../core/device/wake-lock';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { Joystick, JoystickVector } from '../../../shared/joystick/joystick';
import { RobotsStore } from '../../robots/data-access/robots-store';
import { robotsPageEvents } from '../../robots/data-access/robots.events';

/** Mobile joystick remote page (Phase 3 direct wss:// + Phase 7 relay fallback). */
@Component({
  selector: 'irb-remote-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Joystick],
  template: `
    <div class="mx-auto flex max-w-md flex-col gap-4 p-4">
      <div class="flex items-center justify-between">
        <h1 class="font-display text-xl font-bold text-irb-text">Remote control</h1>
        <span class="irb-chip" [class.is-ok]="link.mode() !== 'offline'">
          {{ link.mode() }}
        </span>
      </div>

      @if (robotsStore.robots().length > 0) {
        <select
          class="min-h-12 w-full rounded-lg border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
          [ngModel]="selectedRobotId()"
          (ngModelChange)="onSelectRobot($event)"
        >
          @for (r of robotsStore.robots(); track r.id) {
            <option [value]="r.id">{{ r.name }} ({{ r.directHost || 'relay only' }})</option>
          }
        </select>
      }

      <input
        type="password"
        [(ngModel)]="pairingToken"
        placeholder="Direct pairing token (optional on relay)"
        class="min-h-12 w-full rounded-lg border border-irb-border bg-irb-panel px-3 text-sm text-irb-text"
      />

      <div class="grid grid-cols-4 gap-2 text-center text-xs">
        <div class="rounded-lg border border-irb-border bg-irb-panel p-2">
          <div class="text-irb-muted">Mode</div>
          <div class="font-semibold text-irb-text">{{ tele()?.oiMode ?? '—' }}</div>
        </div>
        <div class="rounded-lg border border-irb-border bg-irb-panel p-2">
          <div class="text-irb-muted">Battery</div>
          <div class="font-semibold text-irb-text">{{ tele()?.batteryPercent ?? 0 }}%</div>
        </div>
        <div
          class="rounded-lg border p-2"
          [class.border-red-500]="(tele()?.bump ?? 0) > 0"
          [class.border-irb-border]="(tele()?.bump ?? 0) === 0"
        >
          <div class="text-irb-muted">Bump</div>
          <div class="font-semibold">{{ (tele()?.bump ?? 0) > 0 ? 'HIT' : 'Clear' }}</div>
        </div>
        <div
          class="rounded-lg border p-2"
          [class.border-amber-500]="(tele()?.cliff ?? 0) > 0 || (tele()?.wheelDrop ?? 0) > 0"
          [class.border-irb-border]="(tele()?.cliff ?? 0) === 0 && (tele()?.wheelDrop ?? 0) === 0"
        >
          <div class="text-irb-muted">Safety</div>
          <div class="font-semibold">
            {{ (tele()?.cliff ?? 0) > 0 ? 'CLIFF' : (tele()?.wheelDrop ?? 0) > 0 ? 'DROP' : 'OK' }}
          </div>
        </div>
      </div>

      <div class="my-2">
        <irb-joystick (vectorChange)="onJoystick($event)" />
      </div>

      <label class="flex flex-col gap-1 text-sm text-irb-muted">
        Max speed: {{ maxSpeed() }} mm/s
        <input
          type="range"
          min="80"
          max="300"
          step="10"
          [ngModel]="maxSpeed()"
          (ngModelChange)="maxSpeed.set(+$event)"
        />
      </label>

      <div class="grid grid-cols-2 gap-3">
        <button type="button" class="irb-touch rounded-xl bg-red-600 text-base font-bold text-white" (click)="stop()">
          STOP
        </button>
        <button
          type="button"
          class="irb-touch rounded-xl border border-irb-border bg-irb-panel text-base font-semibold text-irb-text"
          (click)="dock()"
        >
          Seek Dock
        </button>
      </div>
    </div>
  `,
})
export class RemotePage implements OnInit, OnDestroy {
  private readonly dispatcher = inject(Dispatcher);
  private readonly wakeLock = inject(WakeLockService);
  protected readonly robotsStore = inject(RobotsStore);
  protected readonly link = inject(RobotLink);

  protected readonly selectedRobotId = signal('');
  protected readonly maxSpeed = signal(200);
  protected pairingToken = '';
  protected readonly tele = computed(() => this.link.latestTelemetry());

  private driveTimer?: ReturnType<typeof setInterval>;
  private lastVector: JoystickVector = { throttle: 0, turn: 0, active: false };

  ngOnInit(): void {
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 25 }));
    void this.wakeLock.acquire();
  }

  ngOnDestroy(): void {
    this.stopDriveLoop();
    void this.wakeLock.release();
  }

  protected onSelectRobot(id: string): void {
    this.selectedRobotId.set(id);
    const robot = this.robotsStore.robots().find((r) => r.id === id);
    if (robot) {
      this.maxSpeed.set(robot.maxDriveSpeedMmPerSec);
      this.link.selectRobot(robot.id, robot.directHost, this.pairingToken || null);
    }
  }

  protected onJoystick(vector: JoystickVector): void {
    this.lastVector = vector;
    if (!this.selectedRobotId() && this.robotsStore.robots().length > 0) {
      this.onSelectRobot(this.robotsStore.robots()[0].id);
    }
    if (vector.active) {
      this.startDriveLoop();
      this.emitDrive();
    } else {
      this.stopDriveLoop();
      this.link.sendDrive(0, 0);
    }
  }

  protected stop(): void {
    this.stopDriveLoop();
    this.link.sendStop();
  }

  protected dock(): void {
    this.stopDriveLoop();
    this.link.sendDock();
  }

  private startDriveLoop(): void {
    if (this.driveTimer) return;
    // 20 Hz drive stream while thumb holds the joystick (M5 deadman is 300 ms).
    this.driveTimer = setInterval(() => this.emitDrive(), 50);
  }

  private stopDriveLoop(): void {
    if (this.driveTimer) {
      clearInterval(this.driveTimer);
      this.driveTimer = undefined;
    }
  }

  private emitDrive(): void {
    const speed = this.maxSpeed();
    const { throttle, turn } = this.lastVector;
    const left = Math.max(-speed, Math.min(speed, (throttle + turn * 0.65) * speed));
    const right = Math.max(-speed, Math.min(speed, (throttle - turn * 0.65) * speed));
    this.link.sendDrive(left, right);
  }
}
