import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { injectDispatch } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputNumberModule } from '@openng/optimus-ui/inputnumber';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { RobotFirmwareUpdate } from '../../components/robot-firmware-update';
import { RobotScreenView } from '../../components/robot-screen-view';
import { RobotsStore } from '../../data-access/robots-store';
import { robotsPageEvents } from '../../data-access/robots.events';

@Component({
  selector: 'irb-robot-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputTextModule,
    InputNumberModule,
    RobotScreenView,
    RobotFirmwareUpdate,
  ],
  templateUrl: './robot-detail.html',
})
export class RobotDetail {
  readonly id = input<string | undefined>(undefined);

  protected readonly store = inject(RobotsStore);
  private readonly dispatch = injectDispatch(robotsPageEvents);
  private readonly router = inject(Router);
  private readonly clipboard = inject(Clipboard);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly isNew = computed(() => !this.id());
  protected readonly copiedField = signal<'apiKey' | 'robotId' | null>(null);
  private copiedResetTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    directHost: ['', [Validators.maxLength(255)]],
    maxDriveSpeedMmPerSec: [250, [Validators.required, Validators.min(50), Validators.max(300)]],
    maxRecordSpeedMmPerSec: [150, [Validators.required, Validators.min(50), Validators.max(200)]],
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.copiedResetTimer !== null) {
        clearTimeout(this.copiedResetTimer);
      }
    });

    effect(() => {
      const robotId = this.id();
      untracked(() => {
        if (robotId) {
          this.dispatch.detailRequested(robotId);
        } else {
          this.form.reset({
            name: '',
            directHost: 'irobot.local',
            maxDriveSpeedMmPerSec: 250,
            maxRecordSpeedMmPerSec: 150,
          });
        }
      });
    });

    effect(() => {
      const robot = this.store.selected();
      const robotId = this.id();
      if (robot && robotId && robot.id === robotId) {
        untracked(() => {
          this.form.reset({
            name: robot.name,
            directHost: robot.directHost ?? '',
            maxDriveSpeedMmPerSec: robot.maxDriveSpeedMmPerSec,
            maxRecordSpeedMmPerSec: robot.maxRecordSpeedMmPerSec,
          });
        });
      }
    });
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const directHost = values.directHost.trim() || null;

    if (this.isNew()) {
      this.dispatch.registerSubmitted({
        name: values.name,
        directHost,
        maxDriveSpeedMmPerSec: values.maxDriveSpeedMmPerSec,
        maxRecordSpeedMmPerSec: values.maxRecordSpeedMmPerSec,
      });
      return;
    }

    const robot = this.store.selected();
    if (!robot) {
      return;
    }

    this.dispatch.updateSubmitted({
      id: robot.id,
      request: {
        name: values.name,
        directHost,
        maxDriveSpeedMmPerSec: values.maxDriveSpeedMmPerSec,
        maxRecordSpeedMmPerSec: values.maxRecordSpeedMmPerSec,
        rowVersion: robot.rowVersion,
      },
    });
  }

  protected rotateKey(): void {
    const robot = this.store.selected();
    if (robot) {
      this.dispatch.rotateKeyClicked(robot.id);
    }
  }

  protected remove(): void {
    const robot = this.store.selected();
    if (robot) {
      this.dispatch.deleteClicked(robot.id);
      void this.router.navigateByUrl('/robots');
    }
  }

  protected async copyToClipboard(value: string, field: 'apiKey' | 'robotId', label: string): Promise<void> {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      } else {
        copied = this.clipboard.copy(value);
      }
    } catch {
      copied = this.clipboard.copy(value);
    }

    if (copied) {
      this.copiedField.set(field);
      if (this.copiedResetTimer !== null) {
        clearTimeout(this.copiedResetTimer);
      }

      this.copiedResetTimer = setTimeout(() => {
        this.copiedField.set(null);
      }, 2000);
      this.messages.add({ severity: 'success', summary: `${label} copied`, life: 2000 });
    } else {
      this.messages.add({ severity: 'error', summary: `Could not copy ${label}`, life: 3000 });
    }
  }

  protected dismissApiKey(): void {
    if (this.copiedField() === 'apiKey') {
      this.copiedField.set(null);
    }

    this.dispatch.apiKeyDismissed();
  }
}
