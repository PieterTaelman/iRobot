import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { FirmwareUpdater } from '../data-access/firmware-updater';
import { FirmwareProgress, FirmwareRelease } from '../data-access/firmware.models';
import { RobotFirmwareUpdate } from './robot-firmware-update';

describe('RobotFirmwareUpdate', () => {
  let fixture: ComponentFixture<RobotFirmwareUpdate>;
  let progress: Subject<FirmwareProgress>;
  let update: ReturnType<typeof vi.fn>;
  let installRelease: ReturnType<typeof vi.fn>;
  let release: FirmwareRelease;

  const file = new File(['image'], 'firmware.bin');
  const element = () => fixture.nativeElement as HTMLElement;
  const button = () => element().querySelector('button[type="submit"]') as HTMLButtonElement;

  beforeEach(() => {
    progress = new Subject();
    update = vi.fn().mockReturnValue(progress);
    installRelease = vi.fn().mockReturnValue(progress);
    release = { version: null, installedVersion: '0.9.1', updateAvailable: false };
    TestBed.configureTestingModule({
      providers: [
        { provide: FirmwareUpdater, useValue: { update, installRelease, getRelease: () => of(release) } },
        { provide: Router, useValue: { navigateByUrl: vi.fn() } },
      ],
    });
  });

  function open(fileOnly = true): void {
    fixture = TestBed.createComponent(RobotFirmwareUpdate);
    fixture.componentRef.setInput('robotId', 'bot-1');
    fixture.componentRef.setInput('fileOnly', fileOnly);
    fixture.detectChanges();
  }

  function fillIn(): void {
    const fileInput = element().querySelector('#firmware-file') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fileInput.dispatchEvent(new Event('change'));
    const password = element().querySelector('#firmware-password') as HTMLInputElement;
    password.value = ' secret ';
    password.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('starts the update once a file and password are filled in', () => {
    open();
    expect(button().disabled).toBe(true);
    fillIn();
    button().click();
    fixture.detectChanges();

    expect(update).toHaveBeenCalledExactlyOnceWith({ robotId: 'bot-1', file, password: 'secret' });
    expect(element().textContent).toContain('Keep the M5Stack powered on');
    expect(button().disabled).toBe(true);
  });

  it('shows the reason when the update fails', () => {
    open();
    fillIn();
    button().click();
    progress.next({ step: 'failed', error: 'The robot is moving' });
    fixture.detectChanges();

    expect(element().textContent).toContain('The robot is moving');
  });

  it('does not show the update of another robot', () => {
    open();
    fillIn();
    button().click();
    fixture.componentRef.setInput('robotId', 'bot-2');
    fixture.detectChanges();

    expect(element().textContent).not.toContain('Keep the M5Stack powered on');
    expect(button().disabled).toBe(true);
  });

  it('installs the version from the server without a file or password', () => {
    release = { version: '0.10.0', installedVersion: '0.9.1', updateAvailable: true };
    open(false);
    expect(element().querySelector('#firmware-file')).toBeNull();

    (element().querySelector('button') as HTMLButtonElement).click();

    expect(installRelease).toHaveBeenCalledExactlyOnceWith('bot-1');
  });

  it('offers nothing when the robot has the latest version', () => {
    release = { version: '0.9.1', installedVersion: '0.9.1', updateAvailable: false };
    open(false);

    expect(element().textContent).toContain('Up to date');
    expect(element().querySelector('button')).toBeNull();
  });

  it('does not ask for a file on the settings page', () => {
    open(false);

    expect(element().textContent).toBe('');
  });

  it('leaves the version from the server to Home and the settings on the robot page', () => {
    release = { version: '0.10.0', installedVersion: '0.9.1', updateAvailable: true };
    open();

    expect(element().textContent).toBe('');
  });
});
