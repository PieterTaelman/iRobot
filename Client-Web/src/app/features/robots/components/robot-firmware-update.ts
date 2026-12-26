import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { injectDispatch } from '@ngrx/signals/events';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { FirmwareStore } from '../data-access/firmware-store';
import { firmwarePageEvents } from '../data-access/firmware.events';
import { FirmwareStatus } from './firmware-status';

/** Card to update the M5Stack to the version on the server, or a form to use a file when the server has none. */
@Component({
  selector: 'irb-robot-firmware-update',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, FirmwareStatus],
  templateUrl: './robot-firmware-update.html',
})
export class RobotFirmwareUpdate {
  readonly robotId = input.required<string>();
  /** Shows only the form for a file. The version from the server is installed from Home or the settings. */
  readonly fileOnly = input(false);

  private readonly store = inject(FirmwareStore);
  private readonly dispatch = injectDispatch(firmwarePageEvents);

  protected readonly file = signal<File | null>(null);
  protected readonly form = inject(FormBuilder).nonNullable.group({ password: ['', Validators.required] });

  protected readonly step = computed(() => (this.store.robotId() === this.robotId() ? this.store.step() : 'idle'));
  protected readonly statusText = computed(() => (this.step() === 'idle' ? '' : this.store.statusText()));
  protected readonly error = computed(() => (this.step() === 'failed' ? this.store.error() : null));
  /** Also true while another robot is being updated: only one update runs at a time. */
  protected readonly busy = this.store.busy;
  protected readonly release = computed(() => this.store.releases()[this.robotId()]);

  constructor() {
    effect(() => {
      const robotId = this.robotId();
      untracked(() => this.dispatch.releaseRequested(robotId));
    });
  }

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
