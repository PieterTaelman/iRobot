import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { injectDispatch } from '@ngrx/signals/events';
import { FirmwareStore } from '../data-access/firmware-store';
import { firmwarePageEvents } from '../data-access/firmware.events';
import { FirmwareStep } from '../data-access/firmware.models';

const PROGRESS_STEPS: readonly FirmwareStep[] = ['sending', 'restarting', 'trial'];

/** One line about the software of the M5Stack: up to date, update ready, updating, failed or installed. */
@Component({
  selector: 'irb-firmware-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './firmware-status.html',
  host: { class: 'block' },
})
export class FirmwareStatus {
  readonly robotId = input.required<string>();
  /** Shows a cross while there is something to close. */
  readonly closable = input(false);
  readonly closed = output<void>();

  protected readonly store = inject(FirmwareStore);
  private readonly dispatch = injectDispatch(firmwarePageEvents);
  private readonly router = inject(Router);

  protected readonly release = computed(() => this.store.releases()[this.robotId()]);
  protected readonly step = computed(() => (this.store.robotId() === this.robotId() ? this.store.step() : 'idle'));
  protected readonly state = computed(() => {
    const step = this.step();
    if (step === 'failed' || step === 'done') {
      return step;
    }
    if (step !== 'idle') {
      return 'busy';
    }
    if (this.release()?.updateAvailable) {
      return 'available';
    }
    return this.release()?.installedVersion ? 'latest' : 'unknown';
  });

  protected readonly title = computed(() => {
    const version = this.release()?.version ?? '';
    switch (this.state()) {
      case 'available':
        return `Update ${version}`.trim();
      case 'busy':
        return `Updating to ${version}`;
      case 'done':
        return `Updated to ${version}`;
      case 'failed':
        return 'Update failed';
      case 'latest':
        return 'Up to date';
      default:
        return 'Version unknown';
    }
  });

  protected readonly detail = computed(() => {
    const installed = this.release()?.installedVersion;
    switch (this.state()) {
      case 'available':
        return `You have ${installed}. Keep the robot still.`;
      case 'failed':
        return this.store.error();
      case 'latest':
        return `Version ${installed}`;
      case 'unknown':
        return 'Connect the robot first.';
      default:
        return this.store.statusText();
    }
  });

  protected readonly canInstall = computed(
    () => this.state() === 'available' || (this.state() === 'failed' && !!this.release()?.updateAvailable),
  );
  /** For the three parts of the progress bar. */
  protected readonly progress = computed(() => PROGRESS_STEPS.indexOf(this.step()));
  protected readonly segments = PROGRESS_STEPS;

  protected install(): void {
    this.dispatch.releaseInstallClicked(this.robotId());
    // Home shows the progress, also for an update that was started in the settings.
    void this.router.navigateByUrl('/clean');
  }
}
