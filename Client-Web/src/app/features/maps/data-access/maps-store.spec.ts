import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { MapsStore } from './maps-store';
import { mapsPageEvents } from './maps.events';

describe('MapsStore', () => {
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

  it('loads maps list on loadRequested', () => {
    const store = TestBed.inject(MapsStore);
    TestBed.inject(Dispatcher).dispatch(mapsPageEvents.loadRequested(undefined));

    http.expectOne('https://api/api/v1/maps').flush([
      {
        id: 'm1',
        robotId: 'r1',
        name: 'Ground floor',
        version: 2,
        workAreaCount: 1,
        noGoZoneCount: 0,
        channelCount: 0,
        createdAt: '2026-12-20T08:00:00Z',
        modifiedAt: null,
        rowVersion: 'AAAA',
      },
    ]);

    expect(store.maps().length).toBe(1);
    expect(store.maps()[0].name).toBe('Ground floor');
  });
});
