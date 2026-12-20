import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { RobotsApi } from './robots-api';

describe('RobotsApi', () => {
  let api: RobotsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: 'https://api' }],
    });
    api = TestBed.inject(RobotsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests robots with query params', () => {
    api.getRobots({ page: 2, pageSize: 10, search: '965', sortBy: 'Name', sortDescending: true }).subscribe();

    const req = http.expectOne(
      'https://api/api/v1/robots?page=2&pageSize=10&search=965&sortBy=Name&sortDescending=true',
    );
    expect(req.request.method).toBe('GET');
    req.flush({ items: [], totalCount: 0, page: 2, pageSize: 10 });
  });

  it('posts a new robot registration', () => {
    api.registerRobot({ name: 'Roomba 965', directHost: 'irobot.local' }).subscribe();

    const req = http.expectOne('https://api/api/v1/robots');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Roomba 965', directHost: 'irobot.local' });
    req.flush({ robot: { id: '1', name: 'Roomba 965' }, apiKey: 'irb_test' });
  });
});
