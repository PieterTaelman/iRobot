import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { API_BASE_URL } from '../../../../core/api/api-base-url';
import { Robot } from '../../data-access/robot.models';
import { robotsPageEvents } from '../../data-access/robots.events';
import { RobotDetail } from './robot-detail';

describe('RobotDetail', () => {
  let fixture: ComponentFixture<RobotDetail>;
  let http: HttpTestingController;
  let messages: MessageService;
  let clipboardMock: { copy: ReturnType<typeof vi.fn> };
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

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

  beforeEach(async () => {
    clipboardMock = { copy: vi.fn().mockReturnValue(true) };

    await TestBed.configureTestingModule({
      imports: [RobotDetail],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        { provide: API_BASE_URL, useValue: 'https://api' },
        { provide: Clipboard, useValue: clipboardMock },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    messages = TestBed.inject(MessageService);
    fixture = TestBed.createComponent(RobotDetail);
    fixture.componentRef.setInput('id', sampleRobot.id);
    fixture.detectChanges();

    http.expectOne(`https://api/api/v1/robots/${sampleRobot.id}`).flush(sampleRobot);
    fixture.detectChanges();
    http
      .expectOne(`https://api/api/v1/robots/${sampleRobot.id}/firmware/release`)
      .flush({ version: null, installedVersion: '0.1.0', updateAvailable: false });
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
    vi.restoreAllMocks();
  });

  it('copies the Robot ID to clipboard and shows confirmation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const messageSpy = vi.spyOn(messages, 'add');

    const button = fixture.nativeElement.querySelector('button[aria-label="Copy Robot ID"]') as HTMLButtonElement;
    expect(button).not.toBeNull();

    button.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith(sampleRobot.id);
    expect(button.getAttribute('aria-label')).toBe('Robot ID copied');
    expect(messageSpy).toHaveBeenCalledWith({ severity: 'success', summary: 'Robot ID copied', life: 2000 });
  });

  it('copies the API key to clipboard when lastIssuedApiKey is shown', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const messageSpy = vi.spyOn(messages, 'add');

    TestBed.inject(Dispatcher).dispatch(robotsPageEvents.rotateKeyClicked(sampleRobot.id));
    http
      .expectOne({ method: 'POST', url: `https://api/api/v1/robots/${sampleRobot.id}/rotate-api-key` })
      .flush({ robot: sampleRobot, apiKey: 'irb_secret_key_123' });
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('button[aria-label="Copy API key"]') as HTMLButtonElement;
    expect(button).not.toBeNull();

    button.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith('irb_secret_key_123');
    expect(button.getAttribute('aria-label')).toBe('API key copied');
    expect(messageSpy).toHaveBeenCalledWith({ severity: 'success', summary: 'API key copied', life: 2000 });
  });
});
