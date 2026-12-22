export interface DualStickInput {
  /** Left joystick: -1 (full reverse) to +1 (full forward). Magnitude controls speed. */
  throttle: number;
  /** Right joystick: -1 (full left) to +1 (full right). */
  turn: number;
  active: boolean;
}

export interface DriveMixConfig {
  maxSpeedMmPerSec: number;
  turnGain: number;
  deadzone: number;
  /** Progressive response exponent (>= 1): 1.35 gives fine slow control and full speed at the edge. */
  curveExponent?: number;
}

export interface MixedWheels {
  left: number;
  right: number;
  linearSpeedMmPerSec: number;
  speedPercent: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Applies a smooth deadzone (rescaled to 0..1 with no step jump) and a progressive
 * power curve so small thumb deflections give precise low-speed control.
 */
export function applyDeadzoneAndCurve(raw: number, deadzone: number, exponent = 1.35): number {
  const clamped = clamp(raw, -1, 1);
  const abs = Math.abs(clamped);
  const dz = clamp(deadzone, 0, 0.5);
  if (abs < dz) {
    return 0;
  }
  const normalized = (abs - dz) / (1 - dz);
  const curved = Math.pow(normalized, Math.max(1, exponent));
  return Math.sign(clamped) * curved;
}

/**
 * Mixes independent Front/Back (throttle/speed) and Left/Right (steering) axes into
 * clamped differential wheel speeds. Performs a zero-turn spin when steering alone.
 */
export function mixDualStickDrive(input: DualStickInput, config: DriveMixConfig): MixedWheels {
  const max = Math.max(0, config.maxSpeedMmPerSec);
  if (!input.active || max === 0) {
    return { left: 0, right: 0, linearSpeedMmPerSec: 0, speedPercent: 0 };
  }

  const exponent = config.curveExponent ?? 1.35;
  const shapedThrottle = applyDeadzoneAndCurve(input.throttle, config.deadzone, exponent);
  const shapedTurn = applyDeadzoneAndCurve(input.turn, config.deadzone, exponent);

  const linear = shapedThrottle * max;
  const angular = shapedTurn * max * config.turnGain;

  const left = Math.round(clamp(linear + angular, -max, max));
  const right = Math.round(clamp(linear - angular, -max, max));
  const linearSpeedMmPerSec = Math.round(linear);
  const peak = Math.max(Math.abs(left), Math.abs(right));
  const speedPercent = Math.round(Math.min(100, (peak / max) * 100));

  return { left, right, linearSpeedMmPerSec, speedPercent };
}
