import { inject } from '@angular/core';
import { signalStore } from '@ngrx/signals';
import { withEventHandlers } from '@ngrx/signals/events';
import { map } from 'rxjs';
import { RobotHub } from './robot-hub';
import { robotHubEvents } from './robot-hub.events';

/**
 * Turns SignalR pushes from RobotHub into NgRx Events so stores never subscribe directly to the socket.
 */
export const RobotHubBridge = signalStore(
  { providedIn: 'root' },
  withEventHandlers((_, hub = inject(RobotHub)) => ({
    robotChanged$: hub.robotChanged.pipe(map((event) => robotHubEvents.robotChanged(event))),
  })),
);
