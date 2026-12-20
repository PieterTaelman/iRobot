import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { Robot } from './robot.models';
import { RobotsStore } from './robots-store';
import { robotsPageEvents } from './robots.events';

describe('RobotsStore', () => {
  let http: HttpTestingController;

  const sampleRobot: Robot = {
    id: '0192b100-0000-7000-8000-000000000001',
    name: 'Roomba 965',
    firmwareVersion: '0.1.0',
    lastSeenAt: null,
    activeMapId: null,
    directHost: 'irobot.local',
    maxDriveSpeedMmPerSec: 250,
    maxRecordSpeedMmPerSec: 150,
    createdAt: '2026-12-20T08:00:00Z',
    createdBy: 'seed',
    modifiedAt: null,
    modifiedBy: null,
    rowVersion: 'AAAAAAAAB9E=',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        { provide: API_BASE_URL, useValue: 'https://api' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads robots when loadRequested is dispatched', () => {
    const store = TestBed.inject(RobotsStore);
    TestBed.inject(Dispatcher).dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 25 }));

    expect(store.loading()).toBe(true);
    http
      .expectOne('https://api/api/v1/robots?page=1&pageSize=25')
      .flush({ items: [sampleRobot], totalCount: 1, page: 1, pageSize: 25 });

    expect(store.loading()).toBe(false);
    expect(store.robots()).toEqual([sampleRobot]);
    expect(store.totalCount()).toBe(1);
  });

  it('stores the issued API key when a robot is registered', () => {
    const store = TestBed.inject(RobotsStore);
    TestBed.inject(Dispatcher).dispatch(robotsPageEvents.registerSubmitted({ name: 'Roomba 965' }));

    http
      .expectOne({ method: 'POST', url: 'https://api/api/v1/robots' })
      .flush({ robot: sampleRobot, apiKey: 'irb_secret_once' });

    expect(store.saving()).toBe(false);
    expect(store.selected()).toEqual(sampleRobot);
    expect(store.lastIssuedApiKey()).toBe('irb_secret_once');
  });

  it('reloads robots when robotHubEvents.robotChanged arrives', () => {
    const store = TestBed.inject(RobotsStore);
    TestBed.inject(Dispatcher).dispatch(
      robotHubEvents.robotChanged({ robotId: sampleRobot.id, kind: 'Updated' }),
    );

    http
      .expectOne('https://api/api/v1/robots?page=1&pageSize=25&sortBy=Name&sortDescending=false')
      .flush({ items: [sampleRobot], totalCount: 1, page: 1, pageSize: 25 });

    expect(store.robots().length).toBe(1);
  });
});
