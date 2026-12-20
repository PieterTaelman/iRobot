export type LinkMode = 'direct' | 'relay' | 'offline';

export interface GeoPoint {
  x: number;
  y: number;
}

export interface LiveRunState {
  runId: string | null;
  state: string;
  index: number;
  total: number;
  bumps: number;
  distanceMm: number;
  coveragePercent: number;
}

export interface LiveRecordingState {
  kind: string;
  pointCount: number;
  closable: boolean;
}

export interface RobotTelemetry {
  x: number;
  y: number;
  theta: number;
  leftWheel: number;
  rightWheel: number;
  batteryPercent: number;
  oiMode: string;
  bump: number;
  cliff: number;
  wheelDrop: number;
  run: LiveRunState | null;
  recording: LiveRecordingState | null;
  timestamp: string;
}

export interface RobotConnectionEvent {
  robotId: string;
  connected: boolean;
  firmwareVersion?: string | null;
  mapVersion?: number | null;
  timestamp: string;
}

export interface RobotTelemetryEvent {
  robotId: string;
  telemetry: RobotTelemetry;
}

export interface MapChangedEvent {
  mapId: string;
  robotId: string;
  version: number;
  kind: string;
}

export interface RunStatusChangedEvent {
  runId: string;
  robotId: string;
  status: string;
  distanceMm: number;
  bumps: number;
  coveragePercent: number;
  abortReason?: string | null;
}

export interface RecordingPointsEvent {
  robotId: string;
  from: number;
  pts: GeoPoint[];
}

export interface RecordingClosedEvent {
  robotId: string;
  kind: string;
  poly: GeoPoint[];
}

export interface RobotLogEvent {
  robotId: string;
  level: string;
  msg: string;
}

export interface RobotStatus {
  robotId: string;
  connected: boolean;
  firmwareVersion: string | null;
  mapVersion: number | null;
  connectedAt: string | null;
  lastTelemetryAt: string | null;
  telemetry: RobotTelemetry | null;
}
