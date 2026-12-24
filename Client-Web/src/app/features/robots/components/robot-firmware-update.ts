import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { injectDispatch } from '@ngrx/signals/events';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { FirmwareStore } from '../data-access/firmware-store';
import { firmwarePageEvents } from '../data-access/firmware.events';
import { FirmwareStep } from '../data-access/firmware.models';

const STEP_TEXTS: Record<FirmwareStep, string> = {
  idle: '',
  sending: 'Sending the new version. Keep the M5Stack powered on.',
  restarting: 'The M5Stack restarts with the new version.',
  trial: 'The new version runs. The M5Stack tests it for 30 seconds.',
  done: 'The new version is installed and works.',
  failed: '',
};

/** Installs a firmware.bin on the M5Stack over the home Wi-Fi. */
@Component({
  selector: 'irb-robot-firmware-update',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule],
  templateUrl: './robot-firmware-update.html',
})
export class RobotFirmwareUpdate {
  readonly robotId = input.required<string>();

  private readonly store = inject(FirmwareStore);
  private readonly dispatch = injectDispatch(firmwarePageEvents);

  protected readonly file = signal<File | null>(null);
  protected readonly form = inject(FormBuilder).nonNullable.group({ password: ['', Validators.required] });

  protected readonly step = computed(() => (this.store.robotId() === this.robotId() ? this.store.step() : 'idle'));
  protected readonly statusText = computed(() => STEP_TEXTS[this.step()]);
  protected readonly error = computed(() => (this.step() === 'failed' ? this.store.error() : null));
  /** Also true while another robot is being updated: only one update runs at a time. */
  protected readonly busy = computed(() => ['sending', 'restarting', 'trial'].includes(this.store.step()));

  protected chooseFile(event: Event): void {
    this.file.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected submit(): void {
    const file = this.file();
    const password = this.form.getRawValue().password.trim();
    if (file && password && !this.busy()) {
      this.dispatch.updateSubmitted({ robotId: this.robotId(), file, password });
    }
  }
}
