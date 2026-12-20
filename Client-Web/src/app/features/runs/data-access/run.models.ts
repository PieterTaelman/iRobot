import { GeoPoint } from '../../../core/robot-link/robot-link.models';

export interface CleaningRunSummary {
  id: string;
  robotId: string;
  mapId: string;
  mapVersion: number;
  areaIds: string[];
  cleaningMotors: boolean;
  status: string;
  startedAt: string;
  endedAt: string | null;
  distanceMm: number;
  bumps: number;
  coveragePercent: number;
  abortReason: string | null;
  rowVersion: string;
}

export interface CleaningRunDetail extends CleaningRunSummary {
  trail: GeoPoint[];
}

export interface StartCleaningRunRequest {
  robotId: string;
  areaIds: string[];
  cleaningMotors: boolean;
}
