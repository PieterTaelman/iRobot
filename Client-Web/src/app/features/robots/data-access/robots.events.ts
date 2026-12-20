import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import {
  PagedResult,
  RegisterRobotRequest,
  RegisterRobotResponse,
  Robot,
  RobotGridQuery,
  RotateRobotApiKeyResponse,
  UpdateRobotRequest,
} from './robot.models';

export const robotsPageEvents = eventGroup({
  source: 'Robots Page',
  events: {
    loadRequested: type<RobotGridQuery>(),
    detailRequested: type<string>(),
    registerSubmitted: type<RegisterRobotRequest>(),
    updateSubmitted: type<{ id: string; request: UpdateRobotRequest }>(),
    rotateKeyClicked: type<string>(),
    deleteClicked: type<string>(),
    apiKeyDismissed: type<void>(),
  },
});

export const robotsApiEvents = eventGroup({
  source: 'Robots API',
  events: {
    loaded: type<PagedResult<Robot>>(),
    loadFailed: type<void>(),
    detailLoaded: type<Robot>(),
    detailLoadFailed: type<void>(),
    registered: type<RegisterRobotResponse>(),
    updated: type<Robot>(),
    apiKeyRotated: type<RotateRobotApiKeyResponse>(),
    deleted: type<string>(),
    mutationFailed: type<void>(),
  },
});
