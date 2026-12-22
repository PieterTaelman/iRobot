import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import {
  MapDetail,
  MapSummary,
  UpsertChannelRequest,
  UpsertNoGoZoneRequest,
  UpsertWorkAreaRequest,
} from './map.models';

export const mapsPageEvents = eventGroup({
  source: 'Maps Page',
  events: {
    loadRequested: type<string | undefined>(),
    detailRequested: type<string>(),
    createSubmitted: type<{ robotId: string; name: string }>(),
    deleteClicked: type<string>(),
    addWorkArea: type<{ mapId: string; req: UpsertWorkAreaRequest }>(),
    deleteWorkArea: type<{ mapId: string; areaId: string }>(),
    addNoGoZone: type<{ mapId: string; req: UpsertNoGoZoneRequest }>(),
    deleteNoGoZone: type<{ mapId: string; zoneId: string }>(),
    addChannel: type<{ mapId: string; req: UpsertChannelRequest }>(),
    deleteChannel: type<{ mapId: string; channelId: string }>(),
  },
});

export const mapsApiEvents = eventGroup({
  source: 'Maps API',
  events: {
    loaded: type<MapSummary[]>(),
    detailLoaded: type<MapDetail>(),
    deleted: type<string>(),
    failed: type<void>(),
  },
});
