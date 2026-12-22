import { Injectable, computed, effect, inject } from '@angular/core';
import { Dispatcher } from '@ngrx/signals/events';
import { Robot } from '../../features/robots/data-access/robot.models';
import { RobotsStore } from '../../features/robots/data-access/robots-store';
import { AppSettingsStore } from '../../features/settings/data-access/app-settings-store';
import { settingsPageEvents } from '../../features/settings/data-access/settings.events';
import { RobotLink } from './robot-link';

/**
 * Single source of truth for the active robot and its RobotLink connection.
 * Automatically reconnects when the selected robot, direct preference, or pairing token changes.
 */
@Injectable({ providedIn: 'root' })
export class ActiveRobotSession {
  private readonly robotsStore = inject(RobotsStore);
  private readonly settings = inject(AppSettingsStore);
  private readonly link = inject(RobotLink);
  private readonly dispatcher = inject(Dispatcher);

  private lastConnectionKey = '';

  readonly activeRobot = computed<Robot | null>(() => {
    const list = this.robotsStore.robots();
    if (list.length === 0) {
      return null;
    }
    const storedId = this.settings.activeRobotId();
    return list.find((r) => r.id === storedId) ?? list[0];
  });

  readonly effectiveMaxDriveSpeed = computed(
    () => this.settings.maxSpeedOverrideMmPerSec() ?? this.activeRobot()?.maxDriveSpeedMmPerSec ?? 250,
  );

  readonly effectiveMaxRecordSpeed = computed(() => this.activeRobot()?.maxRecordSpeedMmPerSec ?? 150);

  constructor() {
    effect(() => {
      const robot = this.activeRobot();
      if (!robot) {
        return;
      }
      const host = this.settings.preferDirectConnection() ? robot.directHost : null;
      const token = this.settings.directPairingToken().trim();
      const key = `${robot.id}|${host ?? ''}|${token}`;
      if (key === this.lastConnectionKey) {
        return;
      }
      this.lastConnectionKey = key;
      this.link.selectRobot(robot.id, host, token || null);
    });
  }

  selectRobot(robotId: string): void {
    this.dispatcher.dispatch(settingsPageEvents.activeRobotSelected(robotId));
  }

  reconnectNow(): void {
    const robot = this.activeRobot();
    if (!robot) {
      return;
    }
    const host = this.settings.preferDirectConnection() ? robot.directHost : null;
    const token = this.settings.directPairingToken().trim();
    this.lastConnectionKey = `${robot.id}|${host ?? ''}|${token}`;
    this.link.selectRobot(robot.id, host, token || null);
  }
}
