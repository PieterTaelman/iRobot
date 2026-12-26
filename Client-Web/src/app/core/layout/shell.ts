import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { HubConnectionState } from '@microsoft/signalr';
import { Dispatcher } from '@ngrx/signals/events';
import { ToastModule } from '@openng/optimus-ui/toast';
import { filter } from 'rxjs';
import { FirmwareNotice } from '../../features/robots/components/firmware-notice';
import { FirmwareStore } from '../../features/robots/data-access/firmware-store';
import { robotsPageEvents } from '../../features/robots/data-access/robots.events';
import { LandscapeStage } from '../device/landscape-stage';
import { RobotHub } from '../realtime/robot-hub';
import { ActiveRobotSession } from '../robot-link/active-robot-session';
import { RobotLink } from '../robot-link/robot-link';
import { RobotSwitcherSheet } from './robot-switcher-sheet';

interface NavTab {
  id: 'home' | 'remote' | 'maps' | 'history' | 'settings';
  label: string;
  route: string;
}

@Component({
  selector: 'irb-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastModule, RobotSwitcherSheet, FirmwareNotice],
  templateUrl: './shell.html',
})
export class Shell implements OnInit {
  private readonly hub = inject(RobotHub);
  private readonly link = inject(RobotLink);
  private readonly firmware = inject(FirmwareStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dispatcher = inject(Dispatcher);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly stage = inject(LandscapeStage);
  protected readonly session = inject(ActiveRobotSession);

  protected readonly switcherOpen = signal(false);
  protected readonly isFullscreen = signal(false);
  /** Only Home announces an update. On other pages, like the maps, someone may be busy with the robot. */
  private readonly announcesUpdates = signal(false);
  private readonly isCleaning = computed(() => !!this.link.latestTelemetry()?.run);
  protected readonly muteUpdates = computed(() => !this.announcesUpdates() || this.isCleaning());
  /** Keeps an update findable after "Later". */
  protected readonly updateWaiting = computed(() => {
    const robot = this.session.activeRobot();
    return robot !== null && this.firmware.releases()[robot.id]?.updateAvailable === true;
  });

  protected readonly tabs: readonly NavTab[] = [
    { id: 'home', label: 'Home', route: '/clean' },
    { id: 'remote', label: 'Remote', route: '/remote' },
    { id: 'maps', label: 'Maps', route: '/map' },
    { id: 'history', label: 'History', route: '/history' },
    { id: 'settings', label: 'Settings', route: '/settings' },
  ];

  protected readonly activeRobotName = computed(() => this.session.activeRobot()?.name ?? 'IRobot');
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
        return 'Syncing';
      default:
        return 'Offline';
    }
  });

  ngOnInit(): void {
    this.dispatcher.dispatch(robotsPageEvents.loadRequested({ page: 1, pageSize: 25 }));
    this.updateLayout();
    this.router.events
      .pipe(
        filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.updateLayout());
  }

  private updateLayout(): void {
    let current = this.route;
    while (current.firstChild) {
      current = current.firstChild;
    }
    this.isFullscreen.set(current.snapshot.data['fullscreen'] === true);
    this.announcesUpdates.set(current.snapshot.data['updateNotice'] === true);
    this.stage.setLandscapePage(current.snapshot.data['landscape'] === true);
  }
}
