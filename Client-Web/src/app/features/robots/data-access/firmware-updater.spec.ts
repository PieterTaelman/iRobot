import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api/api-base-url';
import { FirmwareUpdater } from './firmware-updater';
import { FirmwareProgress, RobotFirmware } from './firmware.models';

describe('FirmwareUpdater', () => {
  const url = 'https://api/api/v1/robots/bot-1/firmware';
  const oldVersion: RobotFirmware = { nonce: 'n1', partition: 'app0', confirmed: true };
  const newVersion: RobotFirmware = { nonce: 'n2', partition: 'app1', confirmed: true };

  let http: HttpTestingController;
  let progress: FirmwareProgress[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: 'https://api' }],
    });
    http = TestBed.inject(HttpTestingController);
    progress = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  // jsdom has no Blob.arrayBuffer().
  const image = new TextEncoder().encode('image with secret inside');
  const file = { size: image.length, arrayBuffer: () => Promise.resolve(image.buffer) } as unknown as Blob;

  const steps = () => progress.map((p) => p.step);

  function start(password = 'secret'): void {
    TestBed.inject(FirmwareUpdater)
      .update({ robotId: 'bot-1', file, password })
      .subscribe((p) => progress.push(p));
  }

  /** Reading the file and signing are real async work, so wait for the request they lead to. */
  async function expectRequest(method: string) {
    return vi.waitFor(() => http.expectOne({ method, url }));
  }

  async function send(): Promise<void> {
    start();
    (await expectRequest('GET')).flush(oldVersion);
    const post = await expectRequest('POST');
    expect(post.request.headers.get('X-Sha256')).toMatch(/^[0-9a-f]{64}$/);
    expect(post.request.headers.get('X-Auth')).toMatch(/^[0-9a-f]{64}$/);
    post.flush(null);
  }

  it('follows the update until the M5Stack approves the new version', async () => {
    await send();
    expect(steps()).toEqual(['sending', 'restarting']);

    vi.advanceTimersByTime(5000);
    http.expectOne(url).flush({ detail: 'offline' }, { status: 400, statusText: 'Bad Request' });
    vi.advanceTimersByTime(3000);
    http.expectOne(url).flush({ ...newVersion, confirmed: false });
    vi.advanceTimersByTime(3000);
    http.expectOne(url).flush(newVersion);

    expect(steps()).toEqual(['sending', 'restarting', 'trial', 'done']);
    vi.advanceTimersByTime(300000);
  });

  it('tells when the M5Stack went back to the previous version', async () => {
    await send();
    vi.advanceTimersByTime(5000);
    http.expectOne(url).flush(oldVersion);

    expect(progress.at(-1)?.step).toBe('failed');
    expect(progress.at(-1)?.error).toContain('previous version');
  });

  it('gives up after four minutes without an answer', async () => {
    await send();
    vi.advanceTimersByTime(5000);
    const check = http.expectOne(url);
    vi.advanceTimersByTime(240000);

    expect(check.cancelled).toBe(true);
    expect(progress.at(-1)?.error).toContain('did not report back');
  });

  it('sends nothing when the file was built with another password', async () => {
    start('other');
    await vi.waitFor(() => expect(steps()).toEqual(['failed']));
    expect(progress[0].error).toContain('not built with this update password');
  });

  it('shows why the M5Stack refused the update', async () => {
    start();
    (await expectRequest('GET')).flush(oldVersion);
    (await expectRequest('POST')).flush({ detail: 'The robot is moving' }, { status: 400, statusText: 'Bad Request' });

    expect(progress.at(-1)).toEqual({ step: 'failed', error: 'The robot is moving' });
  });

  it('lets the server send its own version and follows it', () => {
    TestBed.inject(FirmwareUpdater)
      .installRelease('bot-1')
      .subscribe((p) => progress.push(p));
    http.expectOne({ method: 'GET', url }).flush(oldVersion);
    http.expectOne({ method: 'POST', url: `${url}/release` }).flush(null);
    vi.advanceTimersByTime(5000);
    http.expectOne(url).flush(newVersion);

    expect(steps()).toEqual(['sending', 'restarting', 'done']);
  });

  it('keeps following when the phone loses the server during the update', () => {
    TestBed.inject(FirmwareUpdater)
      .installRelease('bot-1')
      .subscribe((p) => progress.push(p));
    http.expectOne({ method: 'GET', url }).flush(oldVersion);
    http.expectOne({ method: 'POST', url: `${url}/release` }).error(new ProgressEvent('error'));
    vi.advanceTimersByTime(5000);
    http.expectOne(url).flush(newVersion);

    expect(steps()).toEqual(['sending', 'restarting', 'done']);
  });

  it('shows why the server did not install its version', () => {
    TestBed.inject(FirmwareUpdater)
      .installRelease('bot-1')
      .subscribe((p) => progress.push(p));
    http.expectOne({ method: 'GET', url }).flush(oldVersion);
    http
      .expectOne({ method: 'POST', url: `${url}/release` })
      .flush({ detail: 'The robot is moving' }, { status: 400, statusText: 'Bad Request' });

    expect(progress.at(-1)).toEqual({ step: 'failed', error: 'The robot is moving' });
  });
});
