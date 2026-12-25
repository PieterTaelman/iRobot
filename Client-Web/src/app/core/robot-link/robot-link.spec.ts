import { TestBed } from '@angular/core/testing';
import { HubConnectionState } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { RobotHub } from '../realtime/robot-hub';
import { RobotLink } from './robot-link';
import { RecordingClosedEvent, RecordingPointsEvent, RobotTagScanEvent, normalizeGeoPoints } from './robot-link.models';

describe('normalizeGeoPoints', () => {
  it('accepts both object points and tuple points and filters invalid entries', () => {
    const raw = [
      { x: 100, y: 200 },
      [300, 400],
      { x: Number.NaN, y: 10 },
      [1, Number.POSITIVE_INFINITY],
      { x: 500, y: -150 },
      'bad',
      null,
    ];

    expect(normalizeGeoPoints(raw)).toEqual([
      { x: 100, y: 200 },
      { x: 300, y: 400 },
      { x: 500, y: -150 },
    ]);
    expect(normalizeGeoPoints(null)).toEqual([]);
  });
});

describe('RobotLink', () => {
  function createMockHub() {
    return {
      state: () => HubConnectionState.Connected,
      robotTelemetry: new Subject(),
      recordingPoints: new Subject<RecordingPointsEvent>(),
      recordingClosed: new Subject<RecordingClosedEvent>(),
      robotTagScan: new Subject<RobotTagScanEvent>(),
      sendDrive: vi.fn().mockResolvedValue(undefined),
      stopRobot: vi.fn().mockResolvedValue(undefined),
      seekDock: vi.fn().mockResolvedValue(undefined),
      sendMappingCommand: vi.fn().mockResolvedValue(undefined),
      setSleepSettings: vi.fn().mockResolvedValue(undefined),
      setTagScan: vi.fn().mockResolvedValue(undefined),
    };
  }

  it('falls back to relay when direct host is omitted', () => {
    const mockHub = createMockHub();

    TestBed.configureTestingModule({
      providers: [{ provide: RobotHub, useValue: mockHub }],
    });

    const link = TestBed.inject(RobotLink);
    link.selectRobot('bot-1', null, null);
    expect(link.mode()).toBe('relay');

    link.sendDrive(120, 120);
    expect(mockHub.sendDrive).toHaveBeenCalledWith('bot-1', 120, 120, 1);

    link.sendStop();
    expect(mockHub.stopRobot).toHaveBeenCalledWith('bot-1');
  });

  it('sends the sleep settings of the active robot through the server', async () => {
    const mockHub = createMockHub();

    TestBed.configureTestingModule({
      providers: [{ provide: RobotHub, useValue: mockHub }],
    });

    const link = TestBed.inject(RobotLink);
    link.selectRobot('bot-1', null, null);
    await link.sendSleepSettings({ awakeMinutes: 60, minBatteryPercent: 40 });

    expect(mockHub.setSleepSettings).toHaveBeenCalledWith('bot-1', 60, 40);
  });

  it('passes on what the Bluetooth scan of the active robot hears', async () => {
    const mockHub = createMockHub();

    TestBed.configureTestingModule({
      providers: [{ provide: RobotHub, useValue: mockHub }],
    });

    const link = TestBed.inject(RobotLink);
    link.selectRobot('bot-1', null, null);
    const received: RobotTagScanEvent[] = [];
    link.tagScans.subscribe((ev) => received.push(ev));
    const scan = { running: true, paused: false, problem: null, devices: [] };

    mockHub.robotTagScan.next({ robotId: 'bot-2', scan });
    mockHub.robotTagScan.next({ robotId: 'bot-1', scan });
    expect(received).toEqual([{ robotId: 'bot-1', scan }]);

    await link.sendTagScan(true);
    expect(mockHub.setTagScan).toHaveBeenCalledWith('bot-1', true);
  });

  it('forwards recordingPoints and recordingClosed only for the active robot and awaits sendMapping', async () => {
    const mockHub = createMockHub();
    let resolveCmd!: () => void;
    mockHub.sendMappingCommand.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveCmd = resolve;
        }),
    );

    TestBed.configureTestingModule({
      providers: [{ provide: RobotHub, useValue: mockHub }],
    });

    const link = TestBed.inject(RobotLink);
    link.selectRobot('bot-1', null, null);

    const points: RecordingPointsEvent[] = [];
    const closed: RecordingClosedEvent[] = [];
    link.recordedPoints.subscribe((ev) => points.push(ev));
    link.recordingClosed.subscribe((ev) => closed.push(ev));

    mockHub.recordingPoints.next({ robotId: 'bot-2', from: 0, pts: [{ x: 1, y: 2 }] });
    mockHub.recordingPoints.next({ robotId: 'bot-1', from: 0, pts: [{ x: 10, y: 20 }] });
    mockHub.recordingClosed.next({ robotId: 'bot-2', kind: 'boundary', poly: [{ x: 1, y: 2 }] });
    mockHub.recordingClosed.next({ robotId: 'bot-1', kind: 'boundary', poly: [{ x: 10, y: 20 }] });

    expect(points).toEqual([{ robotId: 'bot-1', from: 0, pts: [{ x: 10, y: 20 }] }]);
    expect(closed).toEqual([{ robotId: 'bot-1', kind: 'boundary', poly: [{ x: 10, y: 20 }] }]);

    let finished = false;
    const promise = link.sendMapping('map.start').then(() => {
      finished = true;
    });
    expect(mockHub.sendMappingCommand).toHaveBeenCalledWith('bot-1', 'map.start', null, null);
    expect(finished).toBe(false);
    resolveCmd();
    await promise;
    expect(finished).toBe(true);
  });
});
