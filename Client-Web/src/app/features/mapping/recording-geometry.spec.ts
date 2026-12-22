import {
  evaluateRecordingStatus,
  finalizeRecordedPolygon,
  isSelfIntersecting,
  polygonAreaSquareMeters,
  polylineLengthMm,
  simplifyDouglasPeucker,
} from './recording-geometry';

describe('recording-geometry', () => {
  it('computes polygon area in square metres and polyline length in millimetres', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ];
    expect(polygonAreaSquareMeters(square)).toBeCloseTo(1, 5);
    expect(polygonAreaSquareMeters(square.slice(0, 2))).toBe(0);
    expect(polylineLengthMm(square)).toBeCloseTo(3000, 5);
  });

  it('rejects a straight line with insufficient area for cleaning zones', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 },
    ];
    const status = evaluateRecordingStatus('boundary', line, { x: 320, y: 0 });
    expect(status.canSave).toBe(false);
    expect(status.areaSquareMeters).toBeCloseTo(0, 5);
    expect(status.hint).toBe('Drive along the edge to trace the cleaning zone');
  });

  it('shows distance to start when area is sufficient but loop is still open', () => {
    const open = [
      { x: 0, y: 0 },
      { x: 1200, y: 0 },
      { x: 1200, y: 1200 },
      { x: 0, y: 1200 },
    ];
    const status = evaluateRecordingStatus('boundary', open, { x: 0, y: 1200 });
    expect(status.canSave).toBe(false);
    expect(status.areaSquareMeters).toBeCloseTo(1.44, 2);
    expect(status.distanceToStartMm).toBeCloseTo(1200, 1);
    expect(status.hint).toContain('Return to start to close');
    expect(status.hint).toContain('1.20 m away');
  });

  it('marks cleaning zone almost closed when >= 0.5 m² and within 450 mm of start', () => {
    const almostClosed = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
      { x: 0, y: 400 },
    ];
    const status = evaluateRecordingStatus('boundary', almostClosed, { x: 0, y: 380 });
    expect(status.canSave).toBe(true);
    expect(status.hint).toBe('Zone almost closed — tap Create & Save Zone');
  });

  it('allows smaller forbidden areas to close when within 450 mm of start', () => {
    const forbidden = [
      { x: 100, y: 100 },
      { x: 500, y: 100 },
      { x: 500, y: 400 },
      { x: 100, y: 400 },
    ];
    const status = evaluateRecordingStatus('nogo', forbidden, { x: 100, y: 350 });
    expect(status.areaSquareMeters).toBeCloseTo(0.12, 3);
    expect(status.canSave).toBe(true);
    expect(status.hint).toBe('Forbidden area almost closed — tap Create & Save Forbidden Area');
  });

  it('allows freely driven paths to save once length >= 100 mm without closing a loop', () => {
    const shortPath = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
    ];
    const tooShort = evaluateRecordingStatus('channel', shortPath, { x: 60, y: 0 });
    expect(tooShort.canSave).toBe(false);
    expect(tooShort.hint).toBe('Drive along the path to connect zones');

    const drivenPath = [
      { x: 0, y: 0 },
      { x: 900, y: 0 },
      { x: 1500, y: 400 },
    ];
    const ready = evaluateRecordingStatus('channel', drivenPath, { x: 1500, y: 400 });
    expect(ready.canSave).toBe(true);
    expect(ready.hint).toContain('Path ready');
    expect(ready.hint).toContain('Create & Save Path');
  });

  it('simplifies collinear points, removes duplicate closing vertex, and trims overshoot self-intersection', () => {
    const noisy = [
      { x: 0, y: 0 },
      { x: 500, y: 5 },
      { x: 1000, y: 0 },
      { x: 1000, y: 500 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
      { x: 10, y: 10 },
    ];
    expect(simplifyDouglasPeucker(noisy, 20).length).toBe(5);
    expect(finalizeRecordedPolygon(noisy, 20)).toEqual([
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ]);

    const overshot = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
      { x: 200, y: -150 },
    ];
    expect(isSelfIntersecting(overshot)).toBe(true);
    const trimmed = finalizeRecordedPolygon(overshot, 20);
    expect(isSelfIntersecting(trimmed)).toBe(false);
    expect(trimmed).toEqual([
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ]);
  });
});
