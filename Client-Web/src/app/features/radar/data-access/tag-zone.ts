/** From close to far. Bluetooth is too rough for meters: a wall or the dog itself also weakens the signal. */
export const TAG_ZONES: readonly string[] = ['Very close', 'Close', 'Further', 'Far'];

/** Weakest signal (dBm) that still counts as the first three zones. Estimates, to be replaced by measurements at home. */
const ZONE_LIMITS: readonly number[] = [-60, -72, -84];

export function tagZone(rssi: number): number {
  const zone = ZONE_LIMITS.findIndex((limit) => rssi >= limit);
  return zone === -1 ? ZONE_LIMITS.length : zone;
}

export function describeAge(ageMs: number): string {
  const seconds = Math.round(ageMs / 1000);
  if (seconds < 2) return 'now';
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}
