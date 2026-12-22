import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

export interface AxisJoystickChange {
  value: number;
  active: boolean;
}

/**
 * Single-axis proportional touch joystick inspired by the Navimow mapping remote.
 * - `vertical`: Front / Back (up = +1 full forward, down = -1 full reverse; magnitude = speed).
 * - `horizontal`: Left / Right (right = +1, left = -1).
 */
@Component({
  selector: 'irb-axis-joystick',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex flex-col items-center gap-2 select-none touch-none' },
  template: `
    <div
      #pad
      role="slider"
      [attr.aria-label]="label() || (isVertical() ? 'Front and back speed' : 'Left and right steering')"
      [attr.aria-orientation]="isVertical() ? 'vertical' : 'horizontal'"
      aria-valuemin="-100"
      aria-valuemax="100"
      [attr.aria-valuenow]="percentValue()"
      [style.width.px]="size()"
      [style.height.px]="size()"
      class="relative flex items-center justify-center rounded-full border border-white/80 bg-white/75 shadow-[0_6px_28px_rgba(15,23,42,0.1)] backdrop-blur-md transition-shadow duration-100 dark:border-slate-600/60 dark:bg-slate-800/75"
      [style.box-shadow]="padShadow()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
      (lostpointercapture)="onPointerUp($event)"
    >
      <!-- Subtle inner guide ring -->
      <div
        class="pointer-events-none absolute inset-4 rounded-full border transition-colors duration-100"
        [class.border-irb-accent]="magnitude() > 0.12"
        [class.border-slate-300/70]="magnitude() <= 0.12"
        [style.opacity]="magnitude() > 0.12 ? 0.35 + magnitude() * 0.65 : 1"
      ></div>

      <!-- Axis rail highlight -->
      @if (isVertical()) {
        <div
          class="pointer-events-none absolute top-7 bottom-7 w-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700/70"
        ></div>
        <!-- Up triangle -->
        <svg
          aria-hidden="true"
          viewBox="0 0 12 8"
          class="pointer-events-none absolute top-2.5 h-2.5 w-3.5 transition-colors duration-75"
          [style.color]="displayValue() > 0.08 ? 'var(--irb-accent)' : 'rgba(100,116,139,0.5)'"
        >
          <path d="M6 0L12 8H0L6 0Z" fill="currentColor" />
        </svg>
        <!-- Down triangle -->
        <svg
          aria-hidden="true"
          viewBox="0 0 12 8"
          class="pointer-events-none absolute bottom-2.5 h-2.5 w-3.5 transition-colors duration-75"
          [style.color]="displayValue() < -0.08 ? 'var(--irb-accent)' : 'rgba(100,116,139,0.5)'"
        >
          <path d="M6 8L0 0H12L6 8Z" fill="currentColor" />
        </svg>
      } @else {
        <div
          class="pointer-events-none absolute right-7 left-7 h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700/70"
        ></div>
        <!-- Left triangle -->
        <svg
          aria-hidden="true"
          viewBox="0 0 8 12"
          class="pointer-events-none absolute left-2.5 h-3.5 w-2.5 transition-colors duration-75"
          [style.color]="displayValue() < -0.08 ? 'var(--irb-accent)' : 'rgba(100,116,139,0.5)'"
        >
          <path d="M0 6L8 0V12L0 6Z" fill="currentColor" />
        </svg>
        <!-- Right triangle -->
        <svg
          aria-hidden="true"
          viewBox="0 0 8 12"
          class="pointer-events-none absolute right-2.5 h-3.5 w-2.5 transition-colors duration-75"
          [style.color]="displayValue() > 0.08 ? 'var(--irb-accent)' : 'rgba(100,116,139,0.5)'"
        >
          <path d="M8 6L0 12V0L8 6Z" fill="currentColor" />
        </svg>
      }

      <!-- Proportional orange halo following thumb intensity -->
      @if (magnitude() > 0.04) {
        <div
          class="pointer-events-none absolute rounded-full border-2 border-irb-accent transition-opacity duration-75"
          [style.inset.px]="2"
          [style.opacity]="0.2 + magnitude() * 0.75"
        ></div>
      }

      <!-- Charcoal pill thumb -->
      <div
        class="pointer-events-none relative flex items-center justify-center rounded-full bg-[#1f2329] text-white shadow-[0_6px_18px_rgba(15,23,42,0.35)]"
        [class.h-16]="isVertical()"
        [class.w-11]="isVertical()"
        [class.flex-col]="isVertical()"
        [class.gap-2]="isVertical()"
        [class.h-11]="!isVertical()"
        [class.w-16]="!isVertical()"
        [class.flex-row]="!isVertical()"
        [class.gap-2]="!isVertical()"
        [class.transition-transform]="!pointerActive()"
        [class.duration-150]="!pointerActive()"
        [style.transform]="thumbTransform()"
      >
        @if (isVertical()) {
          <svg aria-hidden="true" viewBox="0 0 12 8" class="h-2.5 w-3">
            <path
              d="M1 6.5L6 1.5L11 6.5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          </svg>
          <svg aria-hidden="true" viewBox="0 0 12 8" class="h-2.5 w-3">
            <path
              d="M1 1.5L6 6.5L11 1.5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          </svg>
        } @else {
          <svg aria-hidden="true" viewBox="0 0 8 12" class="h-3 w-2.5">
            <path
              d="M6.5 1L1.5 6L6.5 11"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          </svg>
          <svg aria-hidden="true" viewBox="0 0 8 12" class="h-3 w-2.5">
            <path
              d="M1.5 1L6.5 6L1.5 11"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          </svg>
        }
      </div>
    </div>

    @if (label()) {
      <span
        class="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-irb-muted uppercase shadow-sm backdrop-blur-sm dark:bg-slate-800/80"
      >
        {{ label() }}
        @if (magnitude() > 0.04) {
          <span class="ml-1 text-irb-accent tabular-nums">{{ absPercentValue() }}%</span>
        }
      </span>
    }
  `,
})
export class AxisJoystick {
  readonly axis = input.required<'vertical' | 'horizontal'>();
  readonly size = input<number>(176);
  readonly label = input<string>('');
  readonly externalValue = input<number | null>(null);

  readonly axisChange = output<AxisJoystickChange>();

  private readonly padRef = viewChild.required<ElementRef<HTMLDivElement>>('pad');
  private readonly pointerValue = signal(0);
  protected readonly pointerActive = signal(false);
  private pointerId: number | null = null;

  protected readonly isVertical = computed(() => this.axis() === 'vertical');

  protected readonly displayValue = computed(() => {
    if (this.pointerActive()) {
      return this.pointerValue();
    }
    const ext = this.externalValue();
    return ext !== null ? Math.max(-1, Math.min(1, ext)) : 0;
  });

  protected readonly magnitude = computed(() => Math.abs(this.displayValue()));
  protected readonly percentValue = computed(() => Math.round(this.displayValue() * 100));
  protected readonly absPercentValue = computed(() => Math.round(this.magnitude() * 100));

  protected readonly thumbTransform = computed(() => {
    const travel = Math.max(24, this.size() / 2 - 42);
    const val = this.displayValue();
    if (this.isVertical()) {
      const py = -val * travel;
      return `translate3d(0px, ${py.toFixed(1)}px, 0)`;
    }
    const px = val * travel;
    return `translate3d(${px.toFixed(1)}px, 0px, 0)`;
  });

  protected readonly padShadow = computed(() => {
    const mag = this.magnitude();
    if (mag < 0.05) {
      return '0 8px 28px rgba(15, 23, 42, 0.1)';
    }
    const alpha = (0.18 + mag * 0.32).toFixed(2);
    const spread = Math.round(4 + mag * 10);
    return `0 0 0 ${spread}px rgba(241, 102, 34, ${alpha}), 0 8px 28px rgba(15, 23, 42, 0.12)`;
  });

  reset(): void {
    this.pointerId = null;
    this.pointerActive.set(false);
    this.pointerValue.set(0);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (this.pointerId !== null) {
      return;
    }
    event.preventDefault();
    this.pointerId = event.pointerId;
    const pad = this.padRef().nativeElement;
    try {
      pad.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in unit tests or older browsers may not support capture.
    }
    this.pointerActive.set(true);
    this.updateFromEvent(event);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.pointerId !== event.pointerId) {
      return;
    }
    this.updateFromEvent(event);
  }

  protected onPointerUp(event: PointerEvent): void {
    if (this.pointerId !== event.pointerId) {
      return;
    }
    this.reset();
    this.axisChange.emit({ value: 0, active: false });
  }

  private updateFromEvent(event: PointerEvent): void {
    const rect = this.padRef().nativeElement.getBoundingClientRect();
    const travel = Math.max(24, rect.width / 2 - 42);
    let raw = 0;
    if (this.isVertical()) {
      const centerY = rect.top + rect.height / 2;
      raw = -(event.clientY - centerY) / travel;
    } else {
      const centerX = rect.left + rect.width / 2;
      raw = (event.clientX - centerX) / travel;
    }
    const clamped = Math.max(-1, Math.min(1, raw));
    this.pointerValue.set(clamped);
    this.axisChange.emit({ value: clamped, active: true });
  }
}
