import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { FirmwareUpdater } from '../data-access/firmware-updater';
import { FirmwareProgress } from '../data-access/firmware.models';
import { RobotFirmwareUpdate } from './robot-firmware-update';

describe('RobotFirmwareUpdate', () => {
  let fixture: ComponentFixture<RobotFirmwareUpdate>;
  let progress: Subject<FirmwareProgress>;
  let update: ReturnType<typeof vi.fn>;

  const file = new File(['image'], 'firmware.bin');
  const element = () => fixture.nativeElement as HTMLElement;
  const button = () => element().querySelector('button[type="submit"]') as HTMLButtonElement;

  beforeEach(() => {
    progress = new Subject();
    update = vi.fn().mockReturnValue(progress);
    TestBed.configureTestingModule({ providers: [{ provide: FirmwareUpdater, useValue: { update } }] });
    fixture = TestBed.createComponent(RobotFirmwareUpdate);
    fixture.componentRef.setInput('robotId', 'bot-1');
    fixture.detectChanges();
  });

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
    expect(button().disabled).toBe(true);
    fillIn();
    button().click();
    fixture.detectChanges();

    expect(update).toHaveBeenCalledExactlyOnceWith({ robotId: 'bot-1', file, password: 'secret' });
    expect(element().textContent).toContain('Sending the new version');
    expect(button().disabled).toBe(true);
  });

  it('shows the reason when the update fails', () => {
    fillIn();
    button().click();
    progress.next({ step: 'failed', error: 'The robot is moving' });
    fixture.detectChanges();

    expect(element().textContent).toContain('The robot is moving');
  });

  it('does not show the update of another robot', () => {
    fillIn();
    button().click();
    fixture.componentRef.setInput('robotId', 'bot-2');
    fixture.detectChanges();

    expect(element().textContent).not.toContain('Sending the new version');
    expect(button().disabled).toBe(true);
  });
});
