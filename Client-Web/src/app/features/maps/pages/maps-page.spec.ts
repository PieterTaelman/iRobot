import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { MapDetail, MapSummary } from '../data-access/map.models';
import { MapsStore } from '../data-access/maps-store';
import { mapsPageEvents } from '../data-access/maps.events';
import { MapsPage } from './maps-page';

describe('MapsPage', () => {
  const sampleMap: MapDetail = {
    id: 'map-1',
    robotId: 'bot-1',
    name: 'Ground floor',
    version: 2,
    dockX: 0,
    dockY: 0,
    workAreas: [
      {
        id: 'a1',
        name: 'Living',
        polygon: [
          { x: 0, y: 0 },
          { x: 2000, y: 0 },
          { x: 2000, y: 2000 },
          { x: 0, y: 2000 },
        ],
        source: 'Driven',
        cleanByDefault: true,
        areaSquareMeters: 4,
        rowVersion: 'AA==',
      },
    ],
    noGoZones: [
      {
        id: 'n1',
        name: 'Pet bowls',
        polygon: [
          { x: 200, y: 200 },
          { x: 600, y: 200 },
          { x: 600, y: 600 },
          { x: 200, y: 600 },
        ],
        source: 'Driven',
        rowVersion: 'AA==',
      },
    ],
    channels: [
      {
        id: 'c1',
        name: 'Hallway path',
        polyline: [
          { x: 1900, y: 1000 },
          { x: 2900, y: 1000 },
        ],
        widthMm: 400,
        rowVersion: 'AA==',
      },
    ],
    createdAt: '2026-12-20T08:00:00Z',
    createdBy: 'test',
    modifiedAt: null,
    modifiedBy: null,
    rowVersion: 'AA==',
  };

  let fixture: ComponentFixture<MapsPage>;
  let mockDispatcher: { dispatch: ReturnType<typeof vi.fn> };
  let mapsSignal: ReturnType<typeof signal<MapSummary[]>>;
  let selectedSignal: ReturnType<typeof signal<MapDetail | null>>;

  beforeEach(async () => {
    mockDispatcher = { dispatch: vi.fn() };
    mapsSignal = signal<MapSummary[]>([]);
    selectedSignal = signal<MapDetail | null>(sampleMap);

    await TestBed.configureTestingModule({
      imports: [MapsPage],
      providers: [
        provideRouter([]),
        { provide: Dispatcher, useValue: mockDispatcher },
        { provide: RobotLink, useValue: { latestTelemetry: signal(null) } },
        { provide: ActiveRobotSession, useValue: { activeRobot: signal({ id: 'bot-1', activeMapId: 'map-1' }) } },
        {
          provide: MapsStore,
          useValue: {
            maps: mapsSignal,
            selected: selectedSignal,
            loading: signal(false),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MapsPage);
    fixture.detectChanges();
  });

  it('removes Draw No-Go and header Mapping Wizard, and shows Add Zone linked to the selected map', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Draw No-Go');
    expect(text).not.toContain('Mapping Wizard');
    expect(text).toContain('1 cleaning · 1 forbidden · 1 paths');

    const addZoneLink = Array.from(fixture.nativeElement.querySelectorAll('a')).find((a) =>
      (a as HTMLAnchorElement).textContent?.includes('+ Add Zone'),
    ) as HTMLAnchorElement | undefined;
    expect(addZoneLink).toBeDefined();
    expect(addZoneLink?.getAttribute('href')).toBe('/map/wizard?mapId=map-1');
  });

  it('lists cleaning, forbidden, and path entries with delete actions', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Living');
    expect(text).toContain('Forbidden: Pet bowls');
    expect(text).toContain('Path: Hallway path');

    const deleteButtons = Array.from(fixture.nativeElement.querySelectorAll('button')).filter(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Delete',
    ) as HTMLButtonElement[];
    expect(deleteButtons.length).toBe(3);

    deleteButtons[0].click();
    deleteButtons[1].click();
    deleteButtons[2].click();

    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(
      mapsPageEvents.deleteWorkArea({ mapId: 'map-1', areaId: 'a1' }),
    );
    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(
      mapsPageEvents.deleteNoGoZone({ mapId: 'map-1', zoneId: 'n1' }),
    );
    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(
      mapsPageEvents.deleteChannel({ mapId: 'map-1', channelId: 'c1' }),
    );
  });

  function button(label: string): HTMLButtonElement | undefined {
    return Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label,
    );
  }

  it('adds a map through the plus button', async () => {
    expect(fixture.nativeElement.querySelector('#new-map-name')).toBeNull();
    button('Add map')!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const name = fixture.nativeElement.querySelector('#new-map-name') as HTMLInputElement;
    name.value = ' Upstairs ';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button('Create')!.click();
    fixture.detectChanges();

    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(
      mapsPageEvents.createSubmitted({ robotId: 'bot-1', name: 'Upstairs' }),
    );
    expect(fixture.nativeElement.querySelector('#new-map-name')).toBeNull();
  });

  it('deletes a map only after the question is confirmed', () => {
    selectedSignal.set({ ...sampleMap, id: 'map-2', name: 'Beneden' });
    fixture.detectChanges();
    const deleteEvent = mapsPageEvents.deleteClicked('map-2');

    button('Delete map Beneden')!.click();
    fixture.detectChanges();
    expect(mockDispatcher.dispatch).not.toHaveBeenCalledWith(deleteEvent);

    button('Delete map')!.click();
    fixture.detectChanges();
    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(deleteEvent);
    expect(button('Delete map')).toBeUndefined();
  });

  it('can also delete the map the robot cleans with, and says what happens then', () => {
    button('Delete map Ground floor')!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('It cannot clean until you create a new map.');

    mapsSignal.set([
      { id: 'map-1', robotId: 'bot-1', name: 'Ground floor' },
      { id: 'map-2', robotId: 'bot-1', name: 'Upstairs' },
    ] as MapSummary[]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('After this it uses Upstairs');

    button('Delete map')!.click();
    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(mapsPageEvents.deleteClicked('map-1'));
  });

  it('auto-selects a map when none is selected and maps list loads', () => {
    selectedSignal.set(null);
    mapsSignal.set([
      {
        id: 'map-2',
        robotId: 'bot-1',
        name: 'Upstairs',
        version: 1,
        workAreaCount: 0,
        noGoZoneCount: 0,
        channelCount: 0,
        createdAt: '2026-12-20T08:00:00Z',
        modifiedAt: null,
        rowVersion: 'AA==',
      },
    ]);
    fixture.detectChanges();

    expect(mockDispatcher.dispatch).toHaveBeenCalledWith(mapsPageEvents.detailRequested('map-2'));
  });
});
