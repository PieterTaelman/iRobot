import { applyDeadzoneAndCurve, mixDualStickDrive } from './drive-mixer';

describe('drive-mixer', () => {
  const baseConfig = { maxSpeedMmPerSec: 250, turnGain: 0.7, deadzone: 0.08 };

  it('returns zero inside deadzone and ramps smoothly past it', () => {
    expect(applyDeadzoneAndCurve(0.04, 0.08)).toBe(0);
    expect(applyDeadzoneAndCurve(-0.07, 0.08)).toBe(0);
    expect(applyDeadzoneAndCurve(0.09, 0.08)).toBeGreaterThan(0);
    expect(applyDeadzoneAndCurve(0.09, 0.08)).toBeLessThan(0.05);
    expect(applyDeadzoneAndCurve(1, 0.08)).toBeCloseTo(1, 5);
    expect(applyDeadzoneAndCurve(-1, 0.08)).toBeCloseTo(-1, 5);
  });

  it('scales forward speed proportionally as the left stick is held further', () => {
    const speeds = [0.25, 0.5, 0.75, 1.0].map((throttle) =>
      mixDualStickDrive({ throttle, turn: 0, active: true }, baseConfig),
    );

    expect(speeds[0].left).toBeGreaterThan(0);
    expect(speeds[0].left).toBe(speeds[0].right);
    expect(speeds[1].left).toBeGreaterThan(speeds[0].left);
    expect(speeds[2].left).toBeGreaterThan(speeds[1].left);
    expect(speeds[3].left).toBe(250);
    expect(speeds[3].right).toBe(250);
    expect(speeds[3].speedPercent).toBe(100);
  });

  it('drives in reverse with equal negative wheel speeds', () => {
    const out = mixDualStickDrive({ throttle: -0.8, turn: 0, active: true }, baseConfig);
    expect(out.left).toBeLessThan(0);
    expect(out.left).toBe(out.right);
    expect(out.linearSpeedMmPerSec).toBeLessThan(0);
  });

  it('spins in place (zero-turn) when steering alone with throttle centered', () => {
    const rightSpin = mixDualStickDrive({ throttle: 0, turn: 1, active: true }, baseConfig);
    expect(rightSpin.left).toBe(175);
    expect(rightSpin.right).toBe(-175);
    expect(rightSpin.linearSpeedMmPerSec).toBe(0);

    const leftSpin = mixDualStickDrive({ throttle: 0, turn: -1, active: true }, baseConfig);
    expect(leftSpin.left).toBe(-175);
    expect(leftSpin.right).toBe(175);
  });

  it('curves smoothly when forward and steering are held together and clamps to max speed', () => {
    const curved = mixDualStickDrive({ throttle: 0.7, turn: 0.6, active: true }, baseConfig);
    expect(curved.left).toBeGreaterThan(curved.right);
    expect(curved.left).toBeLessThanOrEqual(250);
    expect(curved.right).toBeGreaterThanOrEqual(-250);

    const fullBoth = mixDualStickDrive({ throttle: 1, turn: 1, active: true }, baseConfig);
    expect(fullBoth.left).toBe(250);
    expect(fullBoth.right).toBe(75);
  });

  it('outputs zero when inactive regardless of input values', () => {
    expect(mixDualStickDrive({ throttle: 1, turn: 1, active: false }, baseConfig)).toEqual({
      left: 0,
      right: 0,
      linearSpeedMmPerSec: 0,
      speedPercent: 0,
    });
  });
});
