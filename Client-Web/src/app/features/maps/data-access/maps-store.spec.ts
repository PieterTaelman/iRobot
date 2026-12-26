import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { MapDetail, MapSummary } from './map.models';
import { MapsStore } from './maps-store';
import { mapsApiEvents, mapsPageEvents } from './maps.events';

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

  it('removes a deleted map without asking the server for it again', () => {
    const store = TestBed.inject(MapsStore);
    const dispatcher = TestBed.inject(Dispatcher);
    dispatcher.dispatch(mapsApiEvents.loaded([{ id: 'm1' }, { id: 'm2' }] as MapSummary[]));
    dispatcher.dispatch(mapsApiEvents.detailLoaded({ id: 'm1' } as MapDetail));

    dispatcher.dispatch(mapsPageEvents.deleteClicked('m1'));
    const request = http.expectOne({ method: 'DELETE', url: 'https://api/api/v1/maps/m1' });
    // The live message usually arrives before the answer to the delete itself.
    dispatcher.dispatch(robotHubEvents.mapChanged({ mapId: 'm1', robotId: 'r1', version: 1, kind: 'Deleted' }));
    request.flush(null);

    expect(store.maps().map((m) => m.id)).toEqual(['m2']);
    expect(store.selected()).toBeNull();
  });
});
