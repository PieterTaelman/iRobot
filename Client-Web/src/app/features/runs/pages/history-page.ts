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
    <div class="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <div class="flex rounded-xl border border-irb-border bg-irb-panel p-1">
        <button
          type="button"
          class="irb-touch flex-1 rounded-lg text-sm font-semibold"
          [class.bg-irb-accent]="tab() === 'runs'"
          [class.text-white]="tab() === 'runs'"
          (click)="tab.set('runs')"
        >
          Run History
        </button>
        <button
          type="button"
          class="irb-touch flex-1 rounded-lg text-sm font-semibold"
          [class.bg-irb-accent]="tab() === 'schedules'"
          [class.text-white]="tab() === 'schedules'"
          (click)="tab.set('schedules')"
        >
          Schedules
        </button>
      </div>

      @if (tab() === 'runs') {
        @if (runsStore.selected(); as detail) {
          <div class="flex flex-col gap-2 rounded-xl border border-irb-border bg-irb-panel p-3">
            <div class="flex items-center justify-between text-sm">
              <strong class="text-irb-text">{{ detail.status }} · {{ detail.startedAt | date: 'short' }}</strong>
              <span class="text-irb-muted">{{ detail.coveragePercent | number: '1.0-1' }}%</span>
            </div>
            <irb-map-canvas [height]="220" [trail]="detail.trail" />
          </div>
        }

        <div class="flex flex-col gap-2">
          @for (run of runsStore.runs(); track run.id) {
            <button
              type="button"
              class="irb-touch flex w-full items-center justify-between rounded-xl border border-irb-border bg-irb-panel px-4 py-3 text-left"
              (click)="selectRun(run.id)"
            >
              <div>
                <div class="text-sm font-semibold text-irb-text">
                  {{ run.status }} · {{ run.startedAt | date: 'short' }}
                </div>
                <div class="text-xs text-irb-muted">
                  {{ run.distanceMm / 1000 | number: '1.1-1' }} m · {{ run.bumps }} bumps · v{{ run.mapVersion }}
                </div>
              </div>
              <span class="irb-chip" [class.is-ok]="run.status === 'Finished'">
                {{ run.coveragePercent | number: '1.0-0' }}%
              </span>
            </button>
          } @empty {
            <p class="text-sm text-irb-muted">No cleaning runs recorded yet.</p>
          }
        </div>
      } @else {
        <irb-schedules-panel />
      }
    </div>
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
