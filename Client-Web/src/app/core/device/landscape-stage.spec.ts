import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LandscapeStage } from './landscape-stage';

describe('LandscapeStage', () => {
  let onChange: (event: { matches: boolean }) => void;
  const element = {
    getBoundingClientRect: () => ({ left: 100, top: 200, right: 300, bottom: 600 }),
  } as unknown as Element;
  const touch = { clientX: 280, clientY: 250 } as PointerEvent;

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: (_: string, listener: typeof onChange) => (onChange = listener),
    }));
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
});
