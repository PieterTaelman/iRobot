import { ChangeDetectionStrategy, Component, ElementRef, input, output, signal, viewChild } from '@angular/core';

export interface JoystickVector {
  /** -1 (full left) to +1 (full right) */
  turn: number;
  /** -1 (full reverse) to +1 (full forward) */
  throttle: number;
  active: boolean;
}

/** Mobile thumb-zone touch joystick emitting normalized (throttle, turn) using pointer events. */
@Component({
  selector: 'irb-joystick',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block select-none touch-none' },
  template: `
    <div
      #pad
      class="relative mx-auto flex h-56 w-56 items-center justify-center rounded-full border-2 border-irb-border bg-irb-panel shadow-inner"
      [class.border-irb-accent]="active()"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
    >
      <div class="pointer-events-none absolute inset-6 rounded-full border border-dashed border-irb-border"></div>
      <div class="pointer-events-none h-px w-full bg-irb-border/50"></div>
      <div class="pointer-events-none absolute h-full w-px bg-irb-border/50"></div>
      <div
        class="pointer-events-none absolute h-16 w-16 rounded-full bg-irb-accent shadow-lg transition-transform duration-75"
        [style.transform]="'translate(' + knobX() + 'px, ' + knobY() + 'px)'"
      ></div>
    </div>
  `,
})
export class Joystick {
  readonly deadzone = input<number>(0.12);
  readonly vectorChange = output<JoystickVector>();

  private readonly padRef = viewChild.required<ElementRef<HTMLDivElement>>('pad');
  protected readonly knobX = signal(0);
  protected readonly knobY = signal(0);
  protected readonly active = signal(false);
  private pointerId: number | null = null;

  protected onPointerDown(event: PointerEvent): void {
    if (this.pointerId !== null) {
      return;
    }
    this.pointerId = event.pointerId;
    this.padRef().nativeElement.setPointerCapture(event.pointerId);
    this.active.set(true);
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
    this.pointerId = null;
    this.active.set(false);
    this.knobX.set(0);
    this.knobY.set(0);
    this.vectorChange.emit({ throttle: 0, turn: 0, active: false });
  }

  private updateFromEvent(event: PointerEvent): void {
    const rect = this.padRef().nativeElement.getBoundingClientRect();
    const maxRadius = rect.width / 2 - 32;
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const scale = dist > 0 ? clampedDist / dist : 0;

    const kx = dx * scale;
    const ky = dy * scale;
    this.knobX.set(kx);
    this.knobY.set(ky);

    const nx = maxRadius > 0 ? kx / maxRadius : 0;
    const ny = maxRadius > 0 ? -ky / maxRadius : 0;
    const dz = this.deadzone();

    this.vectorChange.emit({
      throttle: Math.abs(ny) < dz ? 0 : ny,
      turn: Math.abs(nx) < dz ? 0 : nx,
      active: true,
    });
  }
}
