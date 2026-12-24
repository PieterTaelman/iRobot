import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { HubConnectionState } from '@microsoft/signalr';
import { injectDispatch } from '@ngrx/signals/events';
import { ButtonModule } from '@openng/optimus-ui/button';
import { RobotHub } from '../../../core/realtime/robot-hub';
import { FirmwareStore } from '../data-access/firmware-store';
import { firmwarePageEvents } from '../data-access/firmware.events';

/** Announces a new version for the M5Stack on every page, with a button to install it. */
@Component({
  selector: 'irb-firmware-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule],
  templateUrl: './firmware-notice.html',
})
export class FirmwareNotice {
  readonly robotId = input.required<string>();
  readonly robotName = input.required<string>();

  protected readonly store = inject(FirmwareStore);
  private readonly hub = inject(RobotHub);
  private readonly dispatch = injectDispatch(firmwarePageEvents);

  protected readonly step = computed(() => (this.store.robotId() === this.robotId() ? this.store.step() : 'idle'));
  protected readonly release = computed(() => this.store.releases()[this.robotId()]);
  protected readonly newVersion = computed(() => {
    const release = this.release();
    return release?.updateAvailable ? release.version : null;
  });
  protected readonly announced = computed(
    () => this.newVersion() !== null && this.newVersion() !== this.store.postponedVersion(),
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
  }

  protected install(): void {
    this.dispatch.releaseInstallClicked(this.robotId());
  }

  protected postpone(version: string): void {
    this.dispatch.releasePostponed(version);
  }

  protected dismiss(): void {
    this.dispatch.resultDismissed();
  }
}
