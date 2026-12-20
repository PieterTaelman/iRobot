import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Dispatcher } from '@ngrx/signals/events';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsPageEvents } from '../../maps/data-access/maps.events';
import { RobotsStore } from '../../robots/data-access/robots-store';
import { robotsPageEvents } from '../../robots/data-access/robots.events';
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
      <div class="flex flex-col gap-3 rounded-xl border border-irb-border bg-irb-panel p-4">
        <h2 class="text-sm font-semibold text-irb-text">New schedule (Belgian time)</h2>
        <input
          type="text"
          [(ngModel)]="name"
          placeholder="Schedule name (e.g. Weekday morning)"
          class="min-h-12 rounded-lg border border-irb-border bg-transparent px-3 text-sm text-irb-text"
        />
        <div class="flex items-center gap-3">
          <input
            type="time"
            [(ngModel)]="timeOfDay"
            class="min-h-12 rounded-lg border border-irb-border bg-transparent px-3 text-sm text-irb-text"
          />
          <label class="flex items-center gap-2 text-sm text-irb-text">
            <input type="checkbox" [(ngModel)]="cleaningMotors" />
            Brushes + vacuum
          </label>
        </div>
        <div class="flex gap-1">
          @for (d of days; track d.bit) {
            <button
              type="button"
              class="irb-touch flex-1 rounded-lg border text-xs font-bold"
              [class.border-irb-accent]="isDaySelected(d.bit)"
              [class.bg-irb-accent-soft]="isDaySelected(d.bit)"
              [class.border-irb-border]="!isDaySelected(d.bit)"
              (click)="toggleDay(d.bit)"
            >
              {{ d.label }}
            </button>
          }
        </div>
        <button
          type="button"
          class="irb-touch rounded-lg bg-irb-accent text-sm font-bold text-white"
          (click)="addSchedule()"
        >
          Add schedule
        </button>
      </div>

      @for (s of store.schedules(); track s.id) {
        <div class="flex items-center justify-between rounded-xl border border-irb-border bg-irb-panel px-4 py-3">
          <div>
            <div class="text-sm font-semibold text-irb-text">{{ s.name }} · {{ s.timeOfDay }}</div>
            <div class="text-xs text-irb-muted">
              {{ formatDays(s.daysMask) }} · {{ s.cleaningMotors ? 'Vacuum ON' : 'Dry' }}
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="irb-touch rounded-lg border border-irb-border px-3 text-xs"
              (click)="toggleEnabled(s)"
            >
              {{ s.enabled ? 'On' : 'Off' }}
            </button>
            <button type="button" class="irb-touch px-2 text-xs text-red-400" (click)="remove(s.id)">Delete</button>
          </div>
        </div>
      }
    </div>
  `,
})
export class SchedulesPanel implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  private readonly robotsStore = inject(RobotsStore);
  private readonly mapsStore = inject(MapsStore);
  protected readonly store = inject(SchedulesStore);

  protected readonly days = DAY_CHIPS;
  protected readonly daysMask = signal(0b0111110); // Mon-Fri
  protected name = '';
  protected timeOfDay = '09:00';
  protected cleaningMotors = true;

  ngOnInit(): void {
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 10 }));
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
    const robot = this.robotsStore.robots()[0];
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
}
