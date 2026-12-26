import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { HubConnectionState } from '@microsoft/signalr';
import { injectDispatch } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { RobotHub } from '../../../core/realtime/robot-hub';
import { FirmwareStore } from '../data-access/firmware-store';
import { firmwarePageEvents } from '../data-access/firmware.events';
import { FirmwareStatus } from './firmware-status';

const HIDE_RESULT_MS = 8000;

/** Announces a new version for the M5Stack, with a button to install it, and shows the progress. */
@Component({
  selector: 'irb-firmware-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FirmwareStatus],
  template: `
    @if (visible()) {
      <section aria-label="Robot update" class="irb-card pointer-events-auto mx-auto mt-2 max-w-md p-3 shadow-lg">
        <irb-firmware-status [robotId]="robotId()" [closable]="true" (closed)="close()" />
      </section>
    }
  `,
  host: { class: 'block' },
})
export class FirmwareNotice {
  readonly robotId = input.required<string>();
  /** Keeps asking for new versions, but shows nothing. */
  readonly muted = input(false);

  private readonly store = inject(FirmwareStore);
  private readonly hub = inject(RobotHub);
  private readonly messages = inject(MessageService);
  private readonly dispatch = injectDispatch(firmwarePageEvents);

  private readonly step = computed(() => (this.store.robotId() === this.robotId() ? this.store.step() : 'idle'));
  private readonly newVersion = computed(() => {
    const release = this.store.releases()[this.robotId()];
    return release?.updateAvailable ? release.version : null;
  });
  protected readonly visible = computed(
    () =>
      !this.muted() &&
      (this.step() !== 'idle' || (this.newVersion() !== null && this.newVersion() !== this.store.postponedVersion())),
  );

  constructor() {
    effect(() => {
      const robotId = this.robotId();
      // A new version arrives with a restart of the server, so ask again each time the connection comes back.
      this.hub.state();
      untracked(() => {
        if (this.hub.state() !== HubConnectionState.Reconnecting) {
          this.dispatch.releaseRequested(robotId);
        }
      });
    });

    effect((onCleanup) => {
      if (this.step() === 'done') {
        const timer = setTimeout(() => this.dispatch.resultDismissed(), HIDE_RESULT_MS);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  protected close(): void {
    const version = this.newVersion();
    if (this.step() === 'idle' && version) {
      this.dispatch.releasePostponed(version);
      this.messages.add({ severity: 'info', summary: 'You can install it later under Settings', life: 4000 });
      return;
    }
    this.dispatch.resultDismissed();
  }
}
