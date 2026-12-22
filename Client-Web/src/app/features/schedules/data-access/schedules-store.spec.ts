import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { SchedulesStore } from './schedules-store';
import { schedulesPageEvents } from './schedules.events';

describe('SchedulesStore', () => {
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

  it('loads schedules on loadRequested', () => {
    const store = TestBed.inject(SchedulesStore);
    TestBed.inject(Dispatcher).dispatch(schedulesPageEvents.loadRequested(undefined));

    http.expectOne('https://api/api/v1/schedules').flush([
      {
        id: 's1',
        robotId: 'r1',
        name: 'Morning',
        daysMask: 62,
        timeOfDay: '09:00',
        areaIds: ['a1'],
        cleaningMotors: true,
        enabled: true,
        lastTriggeredAt: null,
        rowVersion: 'AAAA',
      },
    ]);

    expect(store.schedules().length).toBe(1);
    expect(store.schedules()[0].name).toBe('Morning');
  });
});
