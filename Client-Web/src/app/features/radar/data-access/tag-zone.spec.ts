import { describeAge, tagZone } from './tag-zone';

describe('tagZone', () => {
  it.each([
    [-40, 0],
    [-60, 0],
    [-61, 1],
    [-72, 1],
    [-84, 2],
    [-85, 3],
    [-110, 3],
  ])('puts %i dBm in zone %i', (rssi, zone) => {
    expect(tagZone(rssi)).toBe(zone);
  });
});

describe('describeAge', () => {
  it.each([
    [300, 'now'],
    [12_000, '12 s ago'],
    [250_000, '4 min ago'],
    [2 * 3_600_000, '2 h ago'],
    [49 * 3_600_000, '2 d ago'],
  ])('writes %i ms as "%s"', (ageMs, text) => {
    expect(describeAge(ageMs)).toBe(text);
  });
});
