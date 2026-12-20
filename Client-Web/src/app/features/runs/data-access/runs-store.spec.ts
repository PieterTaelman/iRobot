import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { RunsStore } from './runs-store';
import { runsPageEvents } from './runs.events';

describe('RunsStore', () => {
  let http: HttpTestingController;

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

  it('loads run history when loadRequested is dispatched', () => {
    const store = TestBed.inject(RunsStore);
    TestBed.inject(Dispatcher).dispatch(runsPageEvents.loadRequested());

    http.expectOne('https://api/api/v1/runs?page=1&pageSize=25').flush({
      items: [
        {
          id: 'run-1',
          robotId: 'r1',
          mapId: 'm1',
          mapVersion: 1,
          areaIds: ['a1'],
          cleaningMotors: true,
          status: 'Finished',
          startedAt: '2026-12-20T09:00:00Z',
          endedAt: '2026-12-20T09:05:00Z',
          distanceMm: 8000,
          bumps: 1,
          coveragePercent: 97.5,
          abortReason: null,
          rowVersion: 'AAAA',
        },
      ],
      totalCount: 1,
      page: 1,
      pageSize: 25,
    });

    expect(store.runs().length).toBe(1);
    expect(store.runs()[0].coveragePercent).toBe(97.5);
  });
});
