import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MapCanvas } from './map-canvas';

describe('MapCanvas', () => {
  let fixture: ComponentFixture<MapCanvas>;
  let selected: string[];
  let time: number;

  beforeEach(() => {
    fixture = TestBed.createComponent(MapCanvas);
    fixture.componentRef.setInput('height', 360);
    fixture.componentRef.setInput('workAreas', [
      {
        id: 'a1',
        name: 'Living',
        polygon: [
          { x: 0, y: 0 },
          { x: 2000, y: 0 },
          { x: 2000, y: 2000 },
          { x: 0, y: 2000 },
        ],
      },
    ]);
    selected = [];
    time = 1000;
    fixture.componentInstance.areaSelected.subscribe((id) => selected.push(id));
    fixture.detectChanges();
  });

  function pointer(type: string, id: number, x: number, y: number): void {
    const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperties(event, {
      pointerId: { value: id },
      isPrimary: { value: id === 1 },
      timeStamp: { value: time },
    });
    fixture.nativeElement.querySelector('canvas').dispatchEvent(event);
  }

  function tap(x: number, y: number): void {
    time += 100;
    pointer('pointerdown', 1, x, y);
    pointer('pointerup', 1, x, y);
  }

  /** True when a tap on the left edge of the fitted zone still hits the zone. */
  function edgeIsInZone(): boolean {
    time += 1000;
    selected.length = 0;
    tap(70, 180);
    return selected.length > 0;
  }

  function pinch(from: number, to: number): void {
    pointer('pointerdown', 1, 180 - from, 180);
    pointer('pointerdown', 2, 180 + from, 180);
    pointer('pointermove', 1, 180 - to, 180);
    pointer('pointermove', 2, 180 + to, 180);
    pointer('pointerup', 1, 180 - to, 180);
    pointer('pointerup', 2, 180 + to, 180);
  }

  it('zooms out with two fingers, and a double tap shows the whole map again', () => {
    expect(edgeIsInZone()).toBe(true);

    pinch(100, 50);
    expect(edgeIsInZone()).toBe(false);

    time += 1000;
    tap(20, 20);
    tap(20, 20);
    expect(edgeIsInZone()).toBe(true);
  });

  it('does not take a pinch for a tap on a zone', () => {
    pinch(20, 20);
    expect(selected).toEqual([]);
  });

  it('does not reset the zoom after two slow taps', () => {
    pinch(100, 50);
    tap(20, 20);
    time += 1000;
    tap(20, 20);
    expect(edgeIsInZone()).toBe(false);
  });
});
