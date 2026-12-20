import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { injectDispatch } from '@ngrx/signals/events';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputNumberModule } from '@openng/optimus-ui/inputnumber';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { RobotsStore } from '../../data-access/robots-store';
import { robotsPageEvents } from '../../data-access/robots.events';

@Component({
  selector: 'irb-robot-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, InputNumberModule],
  templateUrl: './robot-detail.html',
})
export class RobotDetail {
  readonly id = input<string | undefined>(undefined);

  protected readonly store = inject(RobotsStore);
  private readonly dispatch = injectDispatch(robotsPageEvents);
  private readonly router = inject(Router);

  protected readonly isNew = computed(() => !this.id());

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    directHost: ['', [Validators.maxLength(255)]],
    maxDriveSpeedMmPerSec: [250, [Validators.required, Validators.min(50), Validators.max(300)]],
    maxRecordSpeedMmPerSec: [150, [Validators.required, Validators.min(50), Validators.max(200)]],
  });

  constructor() {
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

  protected dismissApiKey(): void {
    this.dispatch.apiKeyDismissed();
  }
}
