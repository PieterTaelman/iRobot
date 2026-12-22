import { GeoPoint } from '../../core/robot-link/robot-link.models';

export type RecordingKind = 'boundary' | 'nogo' | 'channel';

export const ZONE_CLOSE_RADIUS_MM = 450;
export const MIN_BOUNDARY_AREA_SQ_M = 0.5;
export const MIN_NOGO_AREA_SQ_M = 0.05;
export const MIN_PATH_LENGTH_MM = 100;
export const RECORD_SAMPLE_STEP_MM = 30;

const SQUARE_MM_PER_SQ_M = 1_000_000;

export interface RecordingStatus {
  displayPoints: GeoPoint[];
  areaSquareMeters: number;
  distanceToStartMm: number | null;
  pathLengthMm: number;
  canSave: boolean;
  hint: string;
}

/** Shoelace formula area in square metres (always non-negative). */
export function polygonAreaSquareMeters(points: readonly GeoPoint[]): number {
  if (points.length < 3) {
    return 0;
  }

  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }

  return Math.abs(sum) / 2 / SQUARE_MM_PER_SQ_M;
}

/** Total length of a polyline in millimetres. */
export function polylineLengthMm(points: readonly GeoPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

function cross(o: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function onSegment(a: GeoPoint, b: GeoPoint, p: GeoPoint): boolean {
  const eps = 1e-9;
  return (
    p.x <= Math.max(a.x, b.x) + eps &&
    p.x >= Math.min(a.x, b.x) - eps &&
    p.y <= Math.max(a.y, b.y) + eps &&
    p.y >= Math.min(a.y, b.y) - eps
  );
}

function segmentsIntersect(a: GeoPoint, b: GeoPoint, c: GeoPoint, d: GeoPoint): boolean {
  const eps = 1e-9;
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);

  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) {
    return true;
  }
  if (Math.abs(d1) <= eps && onSegment(c, d, a)) {
    return true;
  }
  if (Math.abs(d2) <= eps && onSegment(c, d, b)) {
    return true;
  }
  if (Math.abs(d3) <= eps && onSegment(a, b, c)) {
    return true;
  }
  return Math.abs(d4) <= eps && onSegment(a, b, d);
}

/** Returns true when any two non-adjacent edges of the closed polygon intersect or overlap. */
export function isSelfIntersecting(polygon: readonly GeoPoint[]): boolean {
  const n = polygon.length;
  if (n < 4) {
    return false;
  }

  for (let i = 0; i < n; i++) {
    const a1 = polygon[i];
    const a2 = polygon[(i + 1) % n];

    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) {
        continue;
      }

      const b1 = polygon[j];
      const b2 = polygon[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  return false;
}

function distanceToSegmentMm(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function pointInPolygon(polygon: readonly GeoPoint[], p: GeoPoint): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Distance from `p` to a closed polygon in millimetres (0 if inside or on an edge). */
export function distanceToPolygonMm(polygon: readonly GeoPoint[], p: GeoPoint): number {
  if (polygon.length === 0) {
    return Number.POSITIVE_INFINITY;
  }

  if (polygon.length >= 3 && pointInPolygon(polygon, p)) {
    return 0;
  }

  let best = Number.POSITIVE_INFINITY;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const d = distanceToSegmentMm(p, polygon[j], polygon[i]);
    if (d < best) {
      best = d;
    }
  }

  return best;
}

function simplifyRange(
  points: readonly GeoPoint[],
  start: number,
  end: number,
  toleranceMm: number,
  keep: boolean[],
): void {
  if (end <= start + 1) {
    return;
  }

  let best = -1;
  let index = start;
  for (let i = start + 1; i < end; i++) {
    const d = distanceToSegmentMm(points[i], points[start], points[end]);
    if (d > best) {
      best = d;
      index = i;
    }
  }

  if (best > toleranceMm) {
    keep[index] = true;
    simplifyRange(points, start, index, toleranceMm, keep);
    simplifyRange(points, index, end, toleranceMm, keep);
  }
}

/** Douglas-Peucker polyline simplification matching the backend and firmware tolerance. */
export function simplifyDouglasPeucker(points: readonly GeoPoint[], toleranceMm = 20): GeoPoint[] {
  if (points.length < 3) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }

  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  simplifyRange(points, 0, points.length - 1, toleranceMm, keep);

  const result: GeoPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) {
      result.push({ x: points[i].x, y: points[i].y });
    }
  }

  return result;
}

/**
 * Simplifies a driven polygon, removes a duplicate closing vertex right on top of the start,
 * and trims slight overshoot past the start line that would create a self-crossing tail.
 */
export function finalizeRecordedPolygon(points: readonly GeoPoint[], toleranceMm = 20): GeoPoint[] {
  const simplified = simplifyDouglasPeucker(points, toleranceMm);
  if (simplified.length > 3) {
    const first = simplified[0];
    const last = simplified[simplified.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= RECORD_SAMPLE_STEP_MM) {
      simplified.pop();
    }
  }

  while (simplified.length > 3 && isSelfIntersecting(simplified)) {
    const first = simplified[0];
    const last = simplified[simplified.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) > ZONE_CLOSE_RADIUS_MM) {
      break;
    }
    simplified.pop();
  }

  return simplified;
}

/** Evaluates live recording progress, close-loop / path eligibility, and user-facing guidance. */
export function evaluateRecordingStatus(
  kind: RecordingKind,
  points: readonly GeoPoint[],
  currentPose: GeoPoint | null,
): RecordingStatus {
  const displayPoints: GeoPoint[] = points.map((p) => ({ x: p.x, y: p.y }));
  if (currentPose) {
    const last = displayPoints[displayPoints.length - 1];
    if (!last || Math.hypot(currentPose.x - last.x, currentPose.y - last.y) >= 2) {
      displayPoints.push({ x: currentPose.x, y: currentPose.y });
    }
  }

  if (displayPoints.length === 0) {
    return {
      displayPoints,
      areaSquareMeters: 0,
      distanceToStartMm: null,
      pathLengthMm: 0,
      canSave: false,
      hint:
        kind === 'channel'
          ? 'Drive along the path to connect zones'
          : kind === 'nogo'
            ? 'Drive around the forbidden area'
            : 'Drive along the edge to trace the cleaning zone',
    };
  }

  const start = displayPoints[0];
  const end = displayPoints[displayPoints.length - 1];
  const distanceToStartMm = displayPoints.length >= 2 ? Math.hypot(end.x - start.x, end.y - start.y) : null;
  const pathLengthMm = polylineLengthMm(displayPoints);

  if (kind === 'channel') {
    const canSave = displayPoints.length >= 2 && pathLengthMm >= MIN_PATH_LENGTH_MM;
    return {
      displayPoints,
      areaSquareMeters: 0,
      distanceToStartMm,
      pathLengthMm,
      canSave,
      hint: canSave
        ? `Path ready (${(pathLengthMm / 1000).toFixed(1)} m) — tap Create & Save Path`
        : 'Drive along the path to connect zones',
    };
  }

  const areaSquareMeters = polygonAreaSquareMeters(displayPoints);
  const minArea = kind === 'boundary' ? MIN_BOUNDARY_AREA_SQ_M : MIN_NOGO_AREA_SQ_M;
  const hasEnoughArea = displayPoints.length >= 3 && areaSquareMeters >= minArea;
  const canSave = hasEnoughArea && distanceToStartMm !== null && distanceToStartMm <= ZONE_CLOSE_RADIUS_MM;

  let hint: string;
  if (canSave) {
    hint =
      kind === 'boundary'
        ? 'Zone almost closed — tap Create & Save Zone'
        : 'Forbidden area almost closed — tap Create & Save Forbidden Area';
  } else if (!hasEnoughArea) {
    if (kind === 'boundary') {
      hint =
        areaSquareMeters > 0.05
          ? `Drive around the room (${areaSquareMeters.toFixed(1)} m² · min ${MIN_BOUNDARY_AREA_SQ_M.toFixed(1)} m²)`
          : 'Drive along the edge to trace the cleaning zone';
    } else {
      hint = 'Drive around the forbidden area';
    }
  } else {
    const distMeters = ((distanceToStartMm ?? 0) / 1000).toFixed(2);
    hint = `Return to start to close (${distMeters} m away · ${areaSquareMeters.toFixed(1)} m²)`;
  }

  return {
    displayPoints,
    areaSquareMeters,
    distanceToStartMm,
    pathLengthMm,
    canSave,
    hint,
  };
}
