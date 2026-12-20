import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Dispatcher } from '@ngrx/signals/events';
import { MapCanvas } from '../../../shared/map-canvas/map-canvas';
import { SchedulesPanel } from '../../schedules/components/schedules-panel';
import { RunsStore } from '../data-access/runs-store';
import { runsPageEvents } from '../data-access/runs.events';

@Component({
  selector: 'irb-history-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, DecimalPipe, MapCanvas, SchedulesPanel],
  template: `
    <section class="irb-page">
      <h1 class="irb-page-title">History</h1>

      <div class="grid grid-cols-2 gap-1 rounded-2xl bg-irb-panel p-1.5 shadow-sm">
        <button
          type="button"
          class="irb-touch min-h-11 cursor-pointer rounded-xl border-0 text-sm font-bold transition-colors"
          [class.bg-irb-accent]="tab() === 'runs'"
          [class.text-white]="tab() === 'runs'"
          [class.bg-transparent]="tab() !== 'runs'"
          [class.text-irb-muted]="tab() !== 'runs'"
          (click)="tab.set('runs')"
        >
          Run History
        </button>
        <button
          type="button"
          class="irb-touch min-h-11 cursor-pointer rounded-xl border-0 text-sm font-bold transition-colors"
          [class.bg-irb-accent]="tab() === 'schedules'"
          [class.text-white]="tab() === 'schedules'"
          [class.bg-transparent]="tab() !== 'schedules'"
          [class.text-irb-muted]="tab() !== 'schedules'"
          (click)="tab.set('schedules')"
        >
          Schedules
        </button>
      </div>

      @if (tab() === 'runs') {
        @if (runsStore.selected(); as detail) {
          <div class="irb-card flex flex-col gap-3">
            <div class="flex items-center justify-between text-sm">
              <strong class="text-irb-text">{{ detail.status }} · {{ detail.startedAt | date: 'short' }}</strong>
              <span class="irb-chip is-accent tabular-nums">{{ detail.coveragePercent | number: '1.0-1' }}%</span>
            </div>
            <irb-map-canvas [height]="220" [trail]="detail.trail" />
          </div>
        }

        <div class="flex flex-col gap-2.5">
          @for (run of runsStore.runs(); track run.id) {
            <button
              type="button"
              class="irb-card irb-touch flex w-full cursor-pointer items-center justify-between border-0 text-left"
              (click)="selectRun(run.id)"
            >
              <div>
                <div class="text-sm font-bold text-irb-text">
                  {{ run.status }} · {{ run.startedAt | date: 'short' }}
                </div>
                <div class="mt-0.5 text-xs text-irb-muted tabular-nums">
                  {{ run.distanceMm / 1000 | number: '1.1-1' }} m · {{ run.bumps }} bumps · v{{ run.mapVersion }}
                </div>
              </div>
              <span class="irb-chip tabular-nums" [class.is-ok]="run.status === 'Finished'">
                {{ run.coveragePercent | number: '1.0-0' }}%
              </span>
            </button>
          } @empty {
            <div class="irb-card py-8 text-center text-sm text-irb-muted">No cleaning runs recorded yet.</div>
          }
        </div>
      } @else {
        <irb-schedules-panel />
      }
    </section>
  `,
})
export class HistoryPage implements OnInit {
  private readonly dispatcher = inject(Dispatcher);
  protected readonly runsStore = inject(RunsStore);
  protected readonly tab = signal<'runs' | 'schedules'>('runs');

  ngOnInit(): void {
    this.dispatcher.dispatch(runsPageEvents.loadRequested());
  }

  protected selectRun(id: string): void {
    this.dispatcher.dispatch(runsPageEvents.detailRequested(id));
  }
}
