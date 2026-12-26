import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LandscapeStage } from '../device/landscape-stage';
import { ActiveRobotSession } from '../robot-link/active-robot-session';
import { RobotLink } from '../robot-link/robot-link';
import { RobotsStore } from '../../features/robots/data-access/robots-store';

/** Navimow-style "Switch Device" bottom sheet for choosing the active robot. */
@Component({
  selector: 'irb-robot-switcher-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-50 flex flex-col justify-end"
        role="dialog"
        aria-modal="true"
        aria-label="Switch Device"
      >
        <button
          type="button"
          aria-label="Close device switcher"
          class="absolute inset-0 cursor-pointer border-0 bg-slate-950/45"
          [class.backdrop-blur-xs]="stage.turn() === 0"
          (click)="closed.emit()"
        ></button>

        <div
          class="relative z-10 flex max-h-[82%] flex-col gap-4 rounded-t-[28px] bg-irb-bg px-4 pt-4 pb-[calc(1.25rem+var(--irb-safe-bottom))] shadow-2xl"
        >
          <div class="flex items-center justify-between">
            <button
              type="button"
              aria-label="Close"
              class="irb-icon-btn h-11 w-11 min-w-11 min-h-11 rounded-xl"
              (click)="closed.emit()"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                class="h-5 w-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
              >
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h2 class="m-0 font-display text-lg font-bold text-irb-text">Switch Device</h2>
            <div class="w-11"></div>
          </div>

          <div class="flex flex-col gap-3 overflow-y-auto py-1">
            @for (robot of robotsStore.robots(); track robot.id) {
              @let selected = session.activeRobot()?.id === robot.id;
              <button
                type="button"
                class="irb-card flex w-full cursor-pointer items-center gap-3 border-2 text-left transition-colors"
                [class.border-irb-accent]="selected"
                [class.border-transparent]="!selected"
                (click)="pick(robot.id)"
              >
                <div class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-irb-subtle">
                  <svg aria-hidden="true" viewBox="0 0 48 48" class="h-11 w-11">
                    <circle cx="24" cy="24" r="18" fill="#2b313a" />
                    <path
                      d="M36 13.5A16 16 0 0 1 36 34.5"
                      fill="none"
                      stroke="#f16622"
                      stroke-width="3.5"
                      stroke-linecap="round"
                    />
                    <circle cx="24" cy="24" r="6" fill="#46515f" />
                    <circle cx="31" cy="24" r="2.5" fill="#f16622" />
                  </svg>
                </div>

                <div class="min-w-0 flex-1">
                  <div class="truncate text-base font-bold text-irb-text">{{ robot.name }}</div>
                  <div class="mt-0.5 flex items-center gap-2 text-xs text-irb-muted">
                    <span
                      class="inline-block h-2 w-2 rounded-full"
                      [class.bg-irb-ok]="selected && link.mode() !== 'offline'"
                      [class.bg-slate-400]="!selected || link.mode() === 'offline'"
                    ></span>
                    <span class="truncate">
                      @if (selected) {
                        {{ link.mode() === 'direct' ? 'Direct LAN' : link.mode() === 'relay' ? 'Relay' : 'Offline' }}
                      } @else {
                        {{ robot.directHost || 'Relay only' }}
                      }
                    </span>
                  </div>
                </div>

                @if (selected) {
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-irb-accent-soft text-irb-accent"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      class="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.5"
                    >
                      <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 10.5l3.5 3.5 7.5-7.5" />
                    </svg>
                  </span>
                }
              </button>
            } @empty {
              <div class="irb-card py-6 text-center text-sm text-irb-muted">
                No robots registered yet. Add your Roomba to start driving.
              </div>
            }
          </div>

          <div class="grid grid-cols-2 gap-3 pt-1">
            <a routerLink="/robots" class="irb-btn-charcoal text-sm" (click)="closed.emit()">Manage robots</a>
            <a routerLink="/robots/new" class="irb-btn-primary text-sm" (click)="closed.emit()">+ Add robot</a>
          </div>
        </div>
      </div>
    }
  `,
})
export class RobotSwitcherSheet {
  readonly open = input<boolean>(false);
  readonly closed = output<void>();

  // Chrome blurs only part of a turned page, so the backdrop is just dimmed there.
  protected readonly stage = inject(LandscapeStage);
  protected readonly robotsStore = inject(RobotsStore);
  protected readonly session = inject(ActiveRobotSession);
  protected readonly link = inject(RobotLink);

  protected pick(robotId: string): void {
    this.session.selectRobot(robotId);
    this.closed.emit();
  }
}
