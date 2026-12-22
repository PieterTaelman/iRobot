import { GeoPoint } from '../../../core/robot-link/robot-link.models';

export interface MapSummary {
  id: string;
  robotId: string;
  name: string;
  version: number;
  workAreaCount: number;
  noGoZoneCount: number;
  channelCount: number;
  createdAt: string;
  modifiedAt: string | null;
  rowVersion: string;
}

export interface WorkArea {
  id: string;
  name: string;
  polygon: GeoPoint[];
  source: string;
  cleanByDefault: boolean;
  areaSquareMeters: number;
  rowVersion: string;
}

export interface NoGoZone {
  id: string;
  name: string;
  polygon: GeoPoint[];
  source: string;
  rowVersion: string;
}

export interface MapChannel {
  id: string;
  name: string;
  polyline: GeoPoint[];
  widthMm: number;
  rowVersion: string;
}

export interface MapDetail {
  id: string;
  robotId: string;
  name: string;
  version: number;
  dockX: number;
  dockY: number;
  workAreas: WorkArea[];
  noGoZones: NoGoZone[];
  channels: MapChannel[];
  createdAt: string;
  createdBy: string;
  modifiedAt: string | null;
  modifiedBy: string | null;
  rowVersion: string;
}

export interface UpsertWorkAreaRequest {
  name: string;
  polygon: GeoPoint[];
  source: string;
  cleanByDefault: boolean;
}

export interface UpsertNoGoZoneRequest {
  name: string;
  polygon: GeoPoint[];
  source: string;
}

export interface UpsertChannelRequest {
  name: string;
  polyline: GeoPoint[];
  widthMm: number;
}
