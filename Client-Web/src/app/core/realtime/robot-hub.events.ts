import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { RobotChangedEvent } from '../../features/robots/data-access/robot.models';

/** Server pushes from /hubs/robot, turned into NgRx Events by RobotHubBridge. */
export const robotHubEvents = eventGroup({
  source: 'Robot Hub',
  events: {
    robotChanged: type<RobotChangedEvent>(),
  },
});
