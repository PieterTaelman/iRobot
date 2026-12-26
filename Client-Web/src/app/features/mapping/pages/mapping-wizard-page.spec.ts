import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { Subject } from 'rxjs';
import { LandscapeStage } from '../../../core/device/landscape-stage';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import {
  LinkMode,
  RecordingClosedEvent,
  RecordingPointsEvent,
  RobotTelemetry,
} from '../../../core/robot-link/robot-link.models';
import { MapDetail, MapSummary } from '../../maps/data-access/map.models';
import { MapsStore } from '../../maps/data-access/maps-store';
import { mapsApiEvents, mapsPageEvents } from '../../maps/data-access/maps.events';
import { MappingWizardPage } from './mapping-wizard-page';

function makeTelemetry(x: number, y: number, closable = false): RobotTelemetry {
  return {
    x,
    y,
    theta: 0,
    leftWheel: 0,
    rightWheel: 0,
    batteryPercent: 95,
    oiMode: 'safe',
    bump: 0,
    cliff: 0,
    wheelDrop: 0,
    run: null,
    recording: { kind: 'boundary', pointCount: 0, closable },
    timestamp: new Date().toISOString(),
  };
}

describe('MappingWizardPage', () => {
  let fixture: ComponentFixture<MappingWizardPage>;
  let telemetry$: Subject<RobotTelemetry>;
  let recordedPoints$: Subject<RecordingPointsEvent>;
  let recordingClosed$: Subject<RecordingClosedEvent>;
  let latestTelemetry: ReturnType<typeof signal<RobotTelemetry | null>>;
  let selectedMap: ReturnType<typeof signal<MapDetail | null>>;
  let mapsList: ReturnType<typeof signal<MapSummary[]>>;
  let mockLink: {
    mode: ReturnType<typeof signal<LinkMode>>;
    latestTelemetry: typeof latestTelemetry;
    lastError: ReturnType<typeof signal<string | null>>;
    telemetry: ReturnType<Subject<RobotTelemetry>['asObservable']>;
    recordedPoints: ReturnType<Subject<RecordingPointsEvent>['asObservable']>;
    recordingClosed: ReturnType<Subject<RecordingClosedEvent>['asObservable']>;
    sendMapping: ReturnType<typeof vi.fn>;
    sendDrive: ReturnType<typeof vi.fn>;
    sendDock: ReturnType<typeof vi.fn>;
  };
  let dispatcher: Dispatcher;
  let dispatchSpy: ReturnType<typeof vi.spyOn>;
  let messageAddSpy: ReturnType<typeof vi.spyOn>;

  const emptyMap: MapDetail = {
    id: 'map-1',
    robotId: 'bot-1',
    name: 'Ground floor',
    version: 1,
    dockX: 0,
    dockY: 0,
    workAreas: [],
    noGoZones: [],
    channels: [],
    createdAt: '2026-12-20T08:00:00Z',
    createdBy: 'test',
    modifiedAt: null,
    modifiedBy: null,
    rowVersion: 'AAAA',
  };

  const mapWithZone: MapDetail = {
    ...emptyMap,
    workAreas: [
      {
        id: 'area-1',
        name: 'Living',
        polygon: [
          { x: 0, y: 0 },
          { x: 1000, y: 0 },
          { x: 1000, y: 1000 },
          { x: 0, y: 1000 },
        ],
        source: 'Driven',
        cleanByDefault: true,
        areaSquareMeters: 1,
        rowVersion: 'AAAB',
      },
    ],
  };

  beforeEach(async () => {
    telemetry$ = new Subject<RobotTelemetry>();
    recordedPoints$ = new Subject<RecordingPointsEvent>();
    recordingClosed$ = new Subject<RecordingClosedEvent>();
    latestTelemetry = signal<RobotTelemetry | null>(null);
    selectedMap = signal<MapDetail | null>(emptyMap);
    mapsList = signal<MapSummary[]>([]);

    mockLink = {
      mode: signal<LinkMode>('relay'),
      latestTelemetry,
      lastError: signal<string | null>(null),
      telemetry: telemetry$.asObservable(),
      recordedPoints: recordedPoints$.asObservable(),
      recordingClosed: recordingClosed$.asObservable(),
      sendMapping: vi.fn().mockResolvedValue(undefined),
      sendDrive: vi.fn(),
      sendDock: vi.fn(),
    };

    const messageService = new MessageService();
    messageAddSpy = vi.spyOn(messageService, 'add');

    await TestBed.configureTestingModule({
      imports: [MappingWizardPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ mapId: 'map-1' }) } },
        },
        { provide: MessageService, useValue: messageService },
        { provide: RobotLink, useValue: mockLink },
        {
          provide: ActiveRobotSession,
          useValue: {
            activeRobot: signal({ id: 'bot-1', name: 'Roomba 965', activeMapId: 'map-1', maxRecordSpeedMmPerSec: 150 }),
            effectiveMaxRecordSpeed: signal(150),
            reconnectNow: vi.fn(),
          },
        },
        {
          provide: MapsStore,
          useValue: {
            maps: mapsList,
            selected: selectedMap,
          },
        },
      ],
    }).compileComponents();

    dispatcher = TestBed.inject(Dispatcher);
    dispatchSpy = vi.spyOn(dispatcher, 'dispatch');

    fixture = TestBed.createComponent(MappingWizardPage);
    fixture.detectChanges();
  });

  function findButton(label: string): HTMLButtonElement {
    const btn = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes(label),
    ) as HTMLButtonElement | undefined;
    if (!btn) {
      throw new Error(`Button containing "${label}" not found`);
    }
    return btn;
  }

  async function enterRecordStep(buttonLabel = 'Start Mapping'): Promise<void> {
    findButton(buttonLabel).click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows Create Zone title, Zone name input, and all 3 zone type options', () => {
    expect(fixture.nativeElement.querySelector('h1')?.textContent?.trim()).toBe('Create Zone');
    expect(fixture.nativeElement.querySelector('label[for="wizard-zone-name"]')?.textContent?.trim()).toBe('Zone name');

    const radios = Array.from(fixture.nativeElement.querySelectorAll('[role="radio"]')) as HTMLButtonElement[];
    expect(radios.length).toBe(3);
    expect(radios[0].textContent).toContain('Cleaning zone');
    expect(radios[1].textContent).toContain('Forbidden area');
    expect(radios[2].textContent).toContain('Path');
  });

  it('sends map.start on empty map, enables Create & Save Zone when almost closed, and waits for API detailLoaded', async () => {
    const nameInput = fixture.nativeElement.querySelector('#wizard-zone-name') as HTMLInputElement;
    nameInput.value = 'Kitchen';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    await enterRecordStep('Start Mapping');
    expect(mockLink.sendMapping).toHaveBeenNthCalledWith(1, 'map.start');
    expect(mockLink.sendMapping).toHaveBeenNthCalledWith(2, 'rec.start', 'boundary');

    const saveBtn = findButton('Create & Save Zone');
    const statusBanner = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(saveBtn.disabled).toBe(true);

    recordedPoints$.next({
      robotId: 'bot-1',
      from: 0,
      pts: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
        { x: 0, y: 1000 },
      ],
    });
    latestTelemetry.set(makeTelemetry(0, 1000, false));
    fixture.detectChanges();

    expect(saveBtn.disabled).toBe(true);
    expect(statusBanner.textContent).toContain('Return to start to close');

    recordedPoints$.next({
      robotId: 'bot-1',
      from: 4,
      pts: [{ x: 0, y: 350 }],
    });
    latestTelemetry.set(makeTelemetry(0, 350, true));
    fixture.detectChanges();

    expect(saveBtn.disabled).toBe(false);
    expect(statusBanner.textContent).toContain('Zone almost closed — tap Create & Save Zone');

    saveBtn.click();
    await fixture.whenStable();
    expect(mockLink.sendMapping).toHaveBeenCalledWith('rec.done');

    const closedPoly = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
    ];
    recordingClosed$.next({ robotId: 'bot-1', kind: 'boundary', poly: closedPoly });
    fixture.detectChanges();

    expect(dispatchSpy).toHaveBeenCalledWith(
      mapsPageEvents.addWorkArea({
        mapId: 'map-1',
        req: { name: 'Kitchen', polygon: closedPoly, source: 'Driven', cleanByDefault: true },
      }),
    );
    // Must not show success toast before API detailLoaded fires.
    expect(messageAddSpy).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));

    dispatcher.dispatch(mapsApiEvents.detailLoaded(mapWithZone));
    fixture.detectChanges();

    expect(messageAddSpy).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Kitchen saved' }),
    );
    expect(fixture.nativeElement.textContent).toContain('Save & Dock');
  });

  it('tells the robot to stop recording when the page is left while recording', async () => {
    await enterRecordStep('Start Mapping');
    expect(mockLink.sendMapping).not.toHaveBeenCalledWith('rec.cancel');

    fixture.destroy();

    expect(mockLink.sendDrive).toHaveBeenLastCalledWith(0, 0);
    expect(mockLink.sendMapping).toHaveBeenLastCalledWith('rec.cancel');
  });

  it('leaves the robot alone when the page is left before recording', () => {
    fixture.destroy();
    expect(mockLink.sendMapping).not.toHaveBeenCalled();
  });

  it('is a landscape page only while driving', async () => {
    const setLandscapePage = vi.spyOn(TestBed.inject(LandscapeStage), 'setLandscapePage');
    await enterRecordStep('Start Mapping');
    expect(setLandscapePage).toHaveBeenLastCalledWith(true);

    (fixture.nativeElement.querySelector('[aria-label="Cancel recording"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(setLandscapePage).toHaveBeenLastCalledWith(false);
  });

  it('keeps user on record step when API save fails', async () => {
    await enterRecordStep('Start Mapping');

    const path = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
      { x: 0, y: 300 },
    ];
    for (const pt of path) {
      const t = makeTelemetry(pt.x, pt.y, false);
      latestTelemetry.set(t);
      telemetry$.next(t);
    }
    fixture.detectChanges();

    findButton('Create & Save Zone').click();
    await fixture.whenStable();
    recordingClosed$.next({ robotId: 'bot-1', kind: 'boundary', poly: path });
    fixture.detectChanges();

    dispatcher.dispatch(mapsApiEvents.failed());
    fixture.detectChanges();

    expect(messageAddSpy).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(findButton('Create & Save Zone').disabled).toBe(false);
  });

  it('preserves robot pose on non-empty maps and lets Path mode save after driving without closing a loop', async () => {
    selectedMap.set(mapWithZone);
    fixture.detectChanges();

    findButton('Path').click();
    fixture.detectChanges();
    await enterRecordStep('Start Driving Path');

    expect(mockLink.sendMapping).not.toHaveBeenCalledWith('map.start');
    expect(mockLink.sendMapping).toHaveBeenCalledWith('rec.start', 'channel');

    // latestTelemetry is null -> must not hang waiting for rec.done
    telemetry$.next({
      x: 0,
      y: 0,
      theta: 0,
      leftWheel: 0,
      rightWheel: 0,
      batteryPercent: 90,
      oiMode: 'safe',
      bump: 0,
      cliff: 0,
      wheelDrop: 0,
      run: null,
      recording: null,
      timestamp: new Date().toISOString(),
    });
    telemetry$.next({
      x: 500,
      y: 0,
      theta: 0,
      leftWheel: 0,
      rightWheel: 0,
      batteryPercent: 90,
      oiMode: 'safe',
      bump: 0,
      cliff: 0,
      wheelDrop: 0,
      run: null,
      recording: null,
      timestamp: new Date().toISOString(),
    });
    fixture.detectChanges();

    const savePathBtn = findButton('Create & Save Path');
    expect(savePathBtn.disabled).toBe(false);
    savePathBtn.click();
    await fixture.whenStable();

    expect(mockLink.sendMapping).not.toHaveBeenCalledWith('rec.done');
    expect(dispatchSpy).toHaveBeenCalledWith(
      mapsPageEvents.addChannel({
        mapId: 'map-1',
        req: {
          name: 'Path 1',
          polyline: [
            { x: 0, y: 0 },
            { x: 500, y: 0 },
          ],
          widthMm: 400,
        },
      }),
    );
  });
});
