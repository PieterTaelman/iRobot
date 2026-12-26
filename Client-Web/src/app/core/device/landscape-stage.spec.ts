import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LandscapeStage } from './landscape-stage';

describe('LandscapeStage', () => {
  let onChange: (event: { matches: boolean }) => void;
  let sideways: { matches: boolean };
  const element = {
    getBoundingClientRect: () => ({ left: 100, top: 200, right: 300, bottom: 600 }),
  } as unknown as Element;
  const touch = { clientX: 280, clientY: 250 } as PointerEvent;

  beforeEach(() => {
    sideways = { matches: false, addEventListener: () => undefined } as { matches: boolean };
    vi.stubGlobal('matchMedia', (query: string) =>
      query.includes('landscape')
        ? sideways
        : {
            matches: true,
            addEventListener: (_: string, listener: typeof onChange) => (onChange = listener),
          },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('turns only landscape pages, and only while the phone is upright', () => {
    const stage = TestBed.inject(LandscapeStage);
    expect(stage.rotated()).toBe(false);

    stage.setLandscapePage(true);
    expect(stage.rotated()).toBe(true);

    onChange({ matches: false });
    expect(stage.rotated()).toBe(false);
  });

  it('converts touches to the axes of the turned page', () => {
    const stage = TestBed.inject(LandscapeStage);
    expect(stage.localPoint(touch, element)).toEqual({ x: 180, y: 50 });

    stage.setLandscapePage(true);
    expect(stage.localPoint(touch, element)).toEqual({ x: 50, y: 20 });
  });

  it.each([
    { orientation: 90, turn: -90, point: { x: 350, y: 180 } },
    { orientation: -90, turn: 90, point: { x: 50, y: 20 } },
  ])('keeps other pages upright when the phone lies on its side ($orientation)', ({ orientation, turn, point }) => {
    const stage = TestBed.inject(LandscapeStage);
    onChange({ matches: false });
    sideways.matches = true;
    vi.stubGlobal('orientation', orientation);
    window.dispatchEvent(new Event('orientationchange'));

    expect(stage.turn()).toBe(turn);
    expect(stage.localPoint(touch, element)).toEqual(point);

    stage.setLandscapePage(true);
    expect(stage.turn()).toBe(0);
  });

  it('does not turn a page that is only wide because the keyboard is open', () => {
    sideways.matches = true;
    vi.stubGlobal('orientation', 0);
    expect(TestBed.inject(LandscapeStage).turn()).toBe(0);
  });
});
