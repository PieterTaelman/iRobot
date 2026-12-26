import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { HubConnectionState } from '@microsoft/signalr';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { Subject, of } from 'rxjs';
import { RobotHub } from '../../../core/realtime/robot-hub';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { FirmwareUpdater } from '../data-access/firmware-updater';
import { FirmwareProgress, FirmwareRelease } from '../data-access/firmware.models';
import { FirmwareNotice } from './firmware-notice';

describe('FirmwareNotice', () => {
  let fixture: ComponentFixture<FirmwareNotice>;
  let release: FirmwareRelease;
  const progress = new Subject<FirmwareProgress>();
  const installRelease = vi.fn(() => progress);
  const hubState = signal(HubConnectionState.Connected);
  const navigate = vi.fn();

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const button = (label: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label,
    );

  function create(): void {
    fixture = TestBed.createComponent(FirmwareNotice);
    fixture.componentRef.setInput('robotId', 'bot-1');
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    installRelease.mockClear();
    navigate.mockClear();
    hubState.set(HubConnectionState.Connected);
    release = { version: '0.10.0', installedVersion: '0.9.1', updateAvailable: true };
    TestBed.configureTestingModule({
      providers: [
        { provide: FirmwareUpdater, useValue: { installRelease, getRelease: () => of(release) } },
        MessageService,
        { provide: Router, useValue: { navigateByUrl: navigate } },
        { provide: RobotHub, useValue: { state: hubState } },
      ],
    });
  });

  it('announces a new version, installs it after a tap and goes to Home', () => {
    create();
    expect(text()).toContain('Update 0.10.0You have 0.9.1');

    button('Install')?.click();
    fixture.detectChanges();
    expect(installRelease).toHaveBeenCalledExactlyOnceWith('bot-1');
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/clean');
    expect(text()).toContain('Updating to 0.10.0');

    progress.next({ step: 'done' });
    fixture.detectChanges();
    expect(text()).toContain('installed and works');
  });

  it('shows why an update failed and lets the user try again', () => {
    create();
    button('Install')?.click();
    progress.next({ step: 'failed', error: 'The robot is moving' });
    fixture.detectChanges();

    expect(text()).toContain('The robot is moving');
    expect(button('Try again')).toBeDefined();
  });

  it('stays silent after Later, until there is a newer version', () => {
    create();
    button('Later')?.click();
    fixture.detectChanges();
    expect(text()).toBe('');

    release = { ...release, version: '0.11.0' };
    hubState.set(HubConnectionState.Reconnecting);
    fixture.detectChanges();
    hubState.set(HubConnectionState.Connected);
    fixture.detectChanges();
    expect(text()).toContain('Update 0.11.0');
  });

  it('disappears when the robot connects with the latest version', () => {
    create();
    release = { version: '0.10.0', installedVersion: '0.10.0', updateAvailable: false };
    TestBed.inject(Dispatcher).dispatch(
      robotHubEvents.robotConnectionChanged({ robotId: 'bot-1', connected: true, timestamp: '' }),
    );
    fixture.detectChanges();

    expect(text()).toBe('');
  });

  it('hides the good result by itself', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      create();
      release = { version: '0.10.0', installedVersion: '0.10.0', updateAvailable: false };
      button('Install')?.click();
      progress.next({ step: 'done' });
      TestBed.inject(Dispatcher).dispatch(
        robotHubEvents.robotConnectionChanged({ robotId: 'bot-1', connected: true, timestamp: '' }),
      );
      fixture.detectChanges();
      expect(text()).toContain('Updated to 0.10.0');

      vi.advanceTimersByTime(8000);
      fixture.detectChanges();
      expect(text()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays away while it is muted', () => {
    create();
    fixture.componentRef.setInput('muted', true);
    fixture.detectChanges();

    expect(text()).toBe('');
  });
});
