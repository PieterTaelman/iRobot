import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { LandscapeStage } from '../../core/device/landscape-stage';
import { AxisJoystick, AxisJoystickChange } from './axis-joystick';
import { DualStickInput } from './drive-mixer';

/**
 * Dual single-axis proportional joystick controller:
 * - Left stick: Front / Back (throttle & speed proportional to deflection)
 * - Right stick: Left / Right (steering; zero-turn spin when centered)
 * Supports simultaneous multi-touch pointer capture plus desktop WASD / Arrow keys / Space E-STOP.
 */
@Component({
  selector: 'irb-dual-joystick',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AxisJoystick],
  host: {
    class: 'flex w-full items-center justify-between gap-4 select-none touch-none',
    '(window:keydown)': 'onKeyDown($event)',
    '(window:keyup)': 'onKeyUp($event)',
    '(window:blur)': 'releaseSticks()',
    '(window:orientationchange)': 'releaseSticks()',
  },
  template: `
    <irb-axis-joystick
      #throttleStick
      axis="vertical"
      label="Speed"
      [size]="size()"
      [externalValue]="keyThrottle()"
      (axisChange)="onThrottleChange($event)"
    />
    <irb-axis-joystick
      #steerStick
      axis="horizontal"
      label="Steer"
      [size]="size()"
      [externalValue]="keyTurn()"
      (axisChange)="onSteerChange($event)"
    />
  `,
})
export class DualJoystick {
  private readonly stage = inject(LandscapeStage);

  readonly size = input<number>(176);
  readonly enableKeyboard = input<boolean>(true);

  readonly vectorChange = output<DualStickInput>();
  readonly emergencyStop = output<void>();

  private readonly throttleStick = viewChild.required<AxisJoystick>('throttleStick');
  private readonly steerStick = viewChild.required<AxisJoystick>('steerStick');

  private throttlePointer = 0;
  private throttlePointerActive = false;
  private turnPointer = 0;
  private turnPointerActive = false;

  private readonly pressedKeys = signal<ReadonlySet<string>>(new Set());

  protected readonly keyThrottle = computed(() => {
    const keys = this.pressedKeys();
    const fwd = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const rev = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
    const net = fwd - rev;
    return net === 0 ? null : net;
  });

  protected readonly keyTurn = computed(() => {
    const keys = this.pressedKeys();
    const right = keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0;
    const left = keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0;
    const net = right - left;
    return net === 0 ? null : net;
  });

  constructor() {
    // A held finger points in another direction once the page turns, so let go instead of driving somewhere else.
    effect(() => {
      this.stage.rotated();
      untracked(() => this.releaseSticks());
    });
  }

  resetAll(): void {
    this.throttlePointer = 0;
    this.throttlePointerActive = false;
    this.turnPointer = 0;
    this.turnPointerActive = false;
    this.pressedKeys.set(new Set());
    this.throttleStick().reset();
    this.steerStick().reset();
    this.emitCombined();
  }

  protected onThrottleChange(ev: AxisJoystickChange): void {
    this.throttlePointer = ev.value;
    this.throttlePointerActive = ev.active;
    this.emitCombined();
  }

  protected onSteerChange(ev: AxisJoystickChange): void {
    this.turnPointer = ev.value;
    this.turnPointerActive = ev.active;
    this.emitCombined();
  }

  protected onKeyDown(event: KeyboardEvent): void {
    if (!this.enableKeyboard() || this.isFormField(event.target)) {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      this.resetAll();
      this.emergencyStop.emit();
      return;
    }
    if (!this.isDriveKey(event.code)) {
      return;
    }
    event.preventDefault();
    if (this.pressedKeys().has(event.code)) {
      return;
    }
    this.pressedKeys.update((cur) => {
      const next = new Set(cur);
      next.add(event.code);
      return next;
    });
    this.emitCombined();
  }

  protected onKeyUp(event: KeyboardEvent): void {
    if (!this.pressedKeys().has(event.code)) {
      return;
    }
    this.pressedKeys.update((cur) => {
      const next = new Set(cur);
      next.delete(event.code);
      return next;
    });
    this.emitCombined();
  }

  protected releaseSticks(): void {
    if (this.pressedKeys().size > 0 || this.throttlePointerActive || this.turnPointerActive) {
      this.resetAll();
    }
  }

  private emitCombined(): void {
    const kThrottle = this.keyThrottle();
    const kTurn = this.keyTurn();
    const throttle = this.throttlePointerActive ? this.throttlePointer : (kThrottle ?? 0);
    const turn = this.turnPointerActive ? this.turnPointer : (kTurn ?? 0);
    const active = this.throttlePointerActive || this.turnPointerActive || kThrottle !== null || kTurn !== null;
    this.vectorChange.emit({ throttle, turn, active });
  }

  private isDriveKey(code: string): boolean {
    return (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    );
  }

  private isFormField(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }
}
