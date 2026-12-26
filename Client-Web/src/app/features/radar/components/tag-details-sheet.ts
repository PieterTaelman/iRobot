import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface TagDetails {
  name: string;
  brand: string;
  kind: string;
  rssi: number;
  strongest?: number;
  zoneName: string;
  /** False when the numbers are from the last time the tag was heard. */
  live: boolean;
  age: string;
  firstHeard: string;
  distance: string | null;
  address?: string | null;
  battery?: number | null;
  away?: boolean | null;
  /** Closer, away or not moving, while the tag is tracked. */
  trend: string | null;
  canSave: boolean;
  isFavourite: boolean;
  isTracked: boolean;
}

const BATTERY_TEXTS: readonly string[] = ['Full', 'Medium', 'Low', 'Very low'];

/** Bottom sheet with everything that is known about one Bluetooth device. */
@Component({
  selector: 'irb-tag-details-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div
      class="fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="'Details of ' + tag().name"
    >
      <button
        type="button"
        aria-label="Close details"
        class="absolute inset-0 cursor-pointer border-0 bg-slate-950/45 backdrop-blur-xs"
        (click)="closed.emit()"
      ></button>

      <div
        class="relative z-10 mx-auto flex max-h-[86%] w-full max-w-[720px] flex-col gap-3 rounded-t-[28px] bg-irb-bg px-4 pt-4 pb-[calc(1.25rem+var(--irb-safe-bottom))] shadow-2xl"
      >
        <div class="flex items-center gap-3">
          <div class="min-w-0 flex-1">
            <h2 class="m-0 truncate font-display text-xl font-bold text-irb-text">{{ tag().name }}</h2>
            <div class="text-sm text-irb-muted">
              {{ tag().live ? (tag().trend ?? 'Heard now') : 'Not heard now' }}
            </div>
          </div>
          @if (tag().canSave) {
            <button
              type="button"
              class="irb-icon-btn h-11 w-11"
              [class.text-irb-accent]="tag().isFavourite"
              [attr.aria-pressed]="tag().isFavourite"
              aria-label="Favourite"
              (click)="favouriteToggled.emit()"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                class="h-5 w-5"
                [attr.fill]="tag().isFavourite ? 'currentColor' : 'none'"
                stroke="currentColor"
                stroke-width="2"
              >
                <path
                  stroke-linejoin="round"
                  d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z"
                />
              </svg>
            </button>
          }
          <button type="button" aria-label="Close" class="irb-icon-btn h-11 w-11" (click)="closed.emit()">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              class="h-5 w-5"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
            >
              <path stroke-linecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <dl class="irb-card m-0 overflow-y-auto">
          @for (row of rows(); track row.label) {
            <div
              class="flex items-baseline justify-between gap-4 border-0 border-t border-solid border-irb-border py-2.5 first:border-t-0"
            >
              <dt class="shrink-0 text-sm text-irb-muted">{{ row.label }}</dt>
              <dd class="m-0 text-right text-sm font-semibold break-words text-irb-text tabular-nums">
                {{ row.value }}
              </dd>
            </div>
          }
        </dl>

        <p class="m-0 text-xs text-irb-muted">
          Devices change their Bluetooth address now and then. One that told its brand is recognised again.
        </p>

        @if (tag().canSave) {
          <button
            type="button"
            [class]="tag().isTracked ? 'irb-btn-charcoal' : 'irb-btn-primary'"
            (click)="trackingToggled.emit()"
          >
            {{ tag().isTracked ? 'Stop tracking' : 'Track on the radar' }}
          </button>
        } @else {
          <p class="m-0 text-sm text-irb-text">Update the robot in Settings to track a device without a brand.</p>
        }
      </div>
    </div>
  `,
})
export class TagDetailsSheet {
  readonly tag = input.required<TagDetails>();
  readonly closed = output<void>();
  readonly trackingToggled = output<void>();
  readonly favouriteToggled = output<void>();

  protected readonly rows = computed(() => {
    const tag = this.tag();
    const rows: { label: string; value: string | null | undefined }[] = [
      { label: 'Brand', value: tag.brand || 'Not told yet' },
      { label: 'Type', value: tag.kind },
      { label: 'Zone', value: tag.live ? tag.zoneName : `${tag.zoneName} (last time)` },
      { label: 'Distance', value: tag.distance },
      { label: 'Signal', value: `${tag.rssi} dBm` },
      { label: 'Strongest signal', value: tag.strongest === undefined ? null : `${tag.strongest} dBm` },
      { label: 'Last heard', value: tag.age },
      { label: 'First heard', value: tag.firstHeard },
      { label: 'Battery', value: BATTERY_TEXTS[tag.battery ?? -1] },
      { label: "Owner's phone", value: tag.away == null ? null : tag.away ? 'Not nearby' : 'Nearby' },
      { label: 'Bluetooth address', value: tag.address },
    ];
    // The robot does not know everything about every device.
    return rows.filter((row) => row.value);
  });
}
