import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { HubConnectionState } from '@microsoft/signalr';
import { ToastModule } from '@openng/optimus-ui/toast';
import { RobotHub } from '../realtime/robot-hub';
import { RobotLink } from '../robot-link/robot-link';

interface NavTab {
  label: string;
  route: string;
}

@Component({
  selector: 'irb-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastModule],
  templateUrl: './shell.html',
})
export class Shell {
  private readonly hub = inject(RobotHub);
  private readonly link = inject(RobotLink);

  protected readonly tabs: readonly NavTab[] = [
    { label: 'Remote', route: '/remote' },
    { label: 'Map', route: '/map' },
    { label: 'Clean', route: '/clean' },
    { label: 'History', route: '/history' },
    { label: 'Robots', route: '/robots' },
  ];

  protected readonly batteryPercent = computed(() => this.link.latestTelemetry()?.batteryPercent ?? null);

  protected readonly isOnline = computed(
    () => this.link.mode() !== 'offline' || this.hub.state() === HubConnectionState.Connected,
  );

  protected readonly connectionLabel = computed(() => {
    switch (this.link.mode()) {
      case 'direct':
        return 'Direct';
      case 'relay':
        return 'Relay';
      default:
        break;
    }
    switch (this.hub.state()) {
      case HubConnectionState.Connected:
        return 'Live';
      case HubConnectionState.Reconnecting:
        return 'Reconnecting';
      default:
        return 'Offline';
    }
  });
}
