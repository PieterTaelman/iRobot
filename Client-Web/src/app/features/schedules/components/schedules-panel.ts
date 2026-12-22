import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Dispatcher } from '@ngrx/signals/events';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { Schedule } from '../data-access/schedule.models';
import { SchedulesStore } from '../data-access/schedules-store';
import { schedulesPageEvents } from '../data-access/schedules.events';

const DAY_CHIPS = [
  { label: 'M', bit: 1 << 1 },
  { label: 'T', bit: 1 << 2 },
  { label: 'W', bit: 1 << 3 },
  { label: 'T', bit: 1 << 4 },
  { label: 'F', bit: 1 << 5 },
  { label: 'S', bit: 1 << 6 },
  { label: 'S', bit: 1 << 0 },
];

@Component({
  selector: 'irb-schedules-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <div class="flex flex-col gap-4">
      <div class="irb-card flex flex-col gap-4">
        <div class="flex items-center justify-between">
          <h2 class="m-0 text-sm font-bold text-irb-text">New schedule</h2>
          <span class="irb-chip">Belgian time</span>
        </div>

        <div class="flex flex-col gap-1">
          <label for="schedule-name" class="sr-only">Schedule name</label>
          <input
            id="schedule-name"
            type="text"
            [(ngModel)]="name"
            placeholder="Schedule name (e.g. Weekday morning)"
            class="min-h-12 rounded-xl border border-irb-border bg-irb-subtle/50 px-3 text-sm text-irb-text"
          />
        </div>

        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <label for="schedule-time" class="sr-only">Start time</label>
            <input
              id="schedule-time"
              type="time"
              [(ngModel)]="timeOfDay"
              class="min-h-12 rounded-xl border border-irb-border bg-irb-subtle/50 px-3 text-sm font-semibold text-irb-text tabular-nums"
            />
          </div>
          <button
            type="button"
            class="irb-touch min-h-10 cursor-pointer rounded-full border-0 px-4 text-xs font-semibold transition-colors"
            [class.bg-irb-accent-soft]="cleaningMotors"
            [class.text-irb-accent]="cleaningMotors"
            [class.bg-irb-subtle]="!cleaningMotors"
            [class.text-irb-muted]="!cleaningMotors"
            (click)="cleaningMotors = !cleaningMotors"
          >
            {{ cleaningMotors ? 'Brushes + Vacuum' : 'Dry drive' }}
          </button>
        </div>

        <!-- Navimow-style circular day badges -->
        <div class="flex items-center justify-between gap-1.5">
          @for (d of days; track d.bit) {
            <button
              type="button"
              class="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-0 text-xs font-bold transition-colors"
              [class.bg-irb-accent]="isDaySelected(d.bit)"
              [class.text-white]="isDaySelected(d.bit)"
              [class.bg-irb-subtle]="!isDaySelected(d.bit)"
              [class.text-irb-muted]="!isDaySelected(d.bit)"
              (click)="toggleDay(d.bit)"
            >
              {{ d.label }}
            </button>
          }
        </div>

        <button type="button" class="irb-btn-primary w-full" (click)="addSchedule()">Add schedule</button>
      </div>

      @for (s of store.schedules(); track s.id) {
        <div class="irb-card flex flex-col gap-3">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="truncate text-sm font-bold text-irb-text">
                {{ s.name }} · <span class="tabular-nums">{{ s.timeOfDay }}</span>
              </div>
              <div class="mt-0.5 text-xs text-irb-muted">
                {{ formatDays(s.daysMask) }} · {{ s.cleaningMotors ? 'Vacuum ON' : 'Dry' }}
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                role="switch"
                [attr.aria-label]="'Toggle schedule ' + s.name"
                [attr.aria-checked]="s.enabled"
                class="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-0 transition-colors"
                [class.bg-irb-accent]="s.enabled"
                [class.bg-slate-300]="!s.enabled"
                (click)="toggleEnabled(s)"
              >
                <span
                  class="inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform"
                  [class.translate-x-6]="s.enabled"
                  [class.translate-x-1]="!s.enabled"
                ></span>
              </button>
              <button
                type="button"
                class="irb-touch min-h-9 cursor-pointer rounded-xl border-0 bg-irb-danger-soft px-3 text-xs font-semibold text-irb-danger"
                (click)="remove(s.id)"
              >
                Delete
              </button>
            </div>
          </div>

          <!-- Compact 24h timeline bar matching design 3.jpg -->
          <div class="relative h-2.5 w-full overflow-hidden rounded-full bg-irb-subtle">
            <div
              class="absolute top-0 bottom-0 w-10 rounded-full"
              [class.bg-irb-accent]="s.enabled"
              [class.bg-slate-400]="!s.enabled"
              [style.left.%]="timeOffsetPercent(s.timeOfDay)"
            ></div>
          </div>
        </div>
      } @empty {
        <div class="irb-card py-6 text-center text-sm text-irb-muted">
          No schedules yet. Add your first cleaning time.
        </div>
      }
    </div>
  `,
})
export class SchedulesPanel implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  private readonly session = inject(ActiveRobotSession);
  private readonly mapsStore = inject(MapsStore);
  protected readonly store = inject(SchedulesStore);

  protected readonly days = DAY_CHIPS;
  protected readonly daysMask = signal(0b0111110); // Mon-Fri
  protected name = '';
  protected timeOfDay = '09:00';
  protected cleaningMotors = true;

  ngOnInit(): void {
    this.dispatcher.dispatch(mapsPageEvents.loadRequested(undefined));
    this.dispatcher.dispatch(schedulesPageEvents.loadRequested(undefined));
  }

  protected isDaySelected(bit: number): boolean {
    return (this.daysMask() & bit) !== 0;
  }

  protected toggleDay(bit: number): void {
    this.daysMask.update((m) => m ^ bit);
  }

  protected addSchedule(): void {
    const robot = this.session.activeRobot();
    const map = this.mapsStore.selected();
    const areaIds = map?.workAreas.map((a) => a.id) ?? [];
    if (!robot || !this.name.trim() || this.daysMask() === 0 || areaIds.length === 0) return;

    this.dispatcher.dispatch(
      schedulesPageEvents.createSubmitted({
        robotId: robot.id,
        name: this.name.trim(),
        daysMask: this.daysMask(),
        timeOfDay: this.timeOfDay,
        areaIds,
        cleaningMotors: this.cleaningMotors,
        enabled: true,
      }),
    );
    this.name = '';
  }

  protected toggleEnabled(s: Schedule): void {
    this.dispatcher.dispatch(
      schedulesPageEvents.updateSubmitted({
        id: s.id,
        req: {
          name: s.name,
          daysMask: s.daysMask,
          timeOfDay: s.timeOfDay,
          areaIds: s.areaIds,
          cleaningMotors: s.cleaningMotors,
          enabled: !s.enabled,
          rowVersion: s.rowVersion,
        },
      }),
    );
  }

  protected remove(id: string): void {
    this.dispatcher.dispatch(schedulesPageEvents.deleteClicked(id));
  }

  protected formatDays(mask: number): string {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return names.filter((_, idx) => (mask & (1 << idx)) !== 0).join(', ');
  }

  protected timeOffsetPercent(timeOfDay: string): number {
    const [hh, mm] = timeOfDay.split(':').map((n) => Number(n) || 0);
    const totalMinutes = Math.max(0, Math.min(24 * 60 - 60, hh * 60 + mm));
    return (totalMinutes / (24 * 60)) * 100;
  }
}
