export type LinkMode = 'direct' | 'relay' | 'offline';

export interface GeoPoint {
  x: number;
  y: number;
}

/**
 * Accepts point arrays encoded either as `{ x, y }` objects (SignalR / PointDto)
 * or `[x, y]` tuples (direct M5 WebSocket) and drops entries with non-finite coordinates.
 */
export function normalizeGeoPoints(raw: unknown): GeoPoint[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const points: GeoPoint[] = [];
  for (const entry of raw) {
    if (Array.isArray(entry) && entry.length >= 2) {
      const x = Number(entry[0]);
      const y = Number(entry[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        points.push({ x, y });
      }
      continue;
    }

    if (entry && typeof entry === 'object' && 'x' in entry && 'y' in entry) {
      const obj = entry as { x: unknown; y: unknown };
      const x = Number(obj.x);
      const y = Number(obj.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        points.push({ x, y });
      }
    }
  }

  return points;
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

/** Kept on the M5Stack itself; `awakeMinutes` 0 lets the robot sleep whenever it wants. */
export interface RobotSleepSettings {
  awakeMinutes: number;
  minBatteryPercent: number;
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
  /** Missing when the M5Stack runs older firmware. */
  sleep?: RobotSleepSettings | null;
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

/** One shape on the robot's own display; `center` and `left` are text. */
export interface RobotScreenItem {
  kind: 'fill' | 'outline' | 'center' | 'left';
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  font: number;
  color: string;
  text: string | null;
}

export interface RobotScreen {
  width: number;
  height: number;
  background: string;
  items: RobotScreenItem[];
}

export interface RobotScreenEvent {
  robotId: string;
  screen: RobotScreen;
}

/** A Bluetooth tag the robot hears. The strength gives a rough distance and never a direction. */
export interface DetectedTag {
  /** Stays the same until the tag changes its Bluetooth address. See `hasAddressId`. */
  id: number;
  /** The brand, or empty as long as the tag did not tell it. */
  name: string;
  rssi: number;
  ageMs: number;
  /** Missing with robot software before 0.12.0. */
  model?: 'accessory' | 'airtag' | 'airpods' | 'apple' | null;
  /** The Bluetooth address. This and the fields below are missing with robot software before 0.14.0. */
  address?: string | null;
  /** From 0 (full) to 3 (very low). */
  battery?: number | null;
  /** True when the tag says that it is not near the phone of its owner. */
  away?: boolean | null;
}

export interface TagScan {
  running: boolean;
  /** Bluetooth is silent while the robot moves or works. */
  paused: boolean;
  problem: string | null;
  devices: DetectedTag[];
}

export interface RobotTagScanEvent {
  robotId: string;
  scan: TagScan;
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
