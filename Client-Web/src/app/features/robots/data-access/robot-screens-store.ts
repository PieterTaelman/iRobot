import { signalStore, withState } from '@ngrx/signals';
import { on, withReducer } from '@ngrx/signals/events';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { RobotScreen } from '../../../core/robot-link/robot-link.models';

interface RobotScreensState {
  /** The latest picture per robot id. A robot that disconnects loses its picture, so an old one never looks live. */
  screens: Record<string, RobotScreen | undefined>;
}

const initialState: RobotScreensState = { screens: {} };

export const RobotScreensStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withReducer(
    on(robotHubEvents.robotScreen, ({ payload }, state) => ({
      screens: { ...state.screens, [payload.robotId]: payload.screen },
    })),
    on(robotHubEvents.robotConnectionChanged, ({ payload }, state) =>
      payload.connected ? {} : { screens: { ...state.screens, [payload.robotId]: undefined } },
    ),
  ),
);
