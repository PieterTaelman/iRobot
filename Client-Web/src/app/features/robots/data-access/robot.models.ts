export interface PagedResult<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export type RobotSortField = 'Name' | 'LastSeenAt' | 'CreatedAt';

export type RobotChangeKind = 'Registered' | 'Updated' | 'ApiKeyRotated' | 'ActiveMapChanged' | 'Deleted';

export interface Robot {
  id: string;
  name: string;
  firmwareVersion: string | null;
  lastSeenAt: string | null;
  activeMapId: string | null;
  directHost: string | null;
  maxDriveSpeedMmPerSec: number;
  maxRecordSpeedMmPerSec: number;
  createdAt: string;
  createdBy: string;
  modifiedAt: string | null;
  modifiedBy: string | null;
  rowVersion: string;
}

export interface RegisterRobotRequest {
  name: string;
  directHost?: string | null;
  maxDriveSpeedMmPerSec?: number | null;
  maxRecordSpeedMmPerSec?: number | null;
}

export interface RegisterRobotResponse {
  robot: Robot;
  apiKey: string;
}

export interface UpdateRobotRequest {
  name: string;
  directHost: string | null;
  maxDriveSpeedMmPerSec: number;
  maxRecordSpeedMmPerSec: number;
  rowVersion: string;
}

export interface RotateRobotApiKeyResponse {
  robot: Robot;
  apiKey: string;
}

export interface RobotGridQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: RobotSortField;
  sortDescending?: boolean;
}

export interface RobotChangedEvent {
  robotId: string;
  kind: RobotChangeKind;
}
