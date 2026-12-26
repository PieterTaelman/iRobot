import { DetectedTag } from '../../../core/robot-link/robot-link.models';
import { TagSample, calibrationLevel, describeDistance, findFavourite, tagTrend } from './tag-tracking';

const named = (name: string) => ({ name, rssiAtOneMeter: null });
const tag = (id: number, name: string, ageMs = 500): DetectedTag => ({ id, kind: 'other', name, rssi: -60, ageMs });
/** One sample every 2 seconds, the last one at time 0. */
const samples = (...rssi: number[]): TagSample[] =>
  rssi.map((value, i) => ({ at: (i - rssi.length + 1) * 2000, rssi: value }));

describe('findFavourite', () => {
  it('finds the tag again under a new address', () => {
    expect(findFavourite([tag(9, 'Chipolo'), tag(8, 'Rebel')], named('Rebel'), 3)?.id).toBe(8);
    expect(findFavourite([tag(9, 'Chipolo')], named('Rebel'), 9)).toBeNull();
  });

  it('finds a tag without a name by its address only', () => {
    const favourite = { name: '', rssiAtOneMeter: null, unnamed: { id: 70_001, label: 'AirTag 1171' } };
    expect(findFavourite([tag(70_002, ''), tag(70_001, '')], favourite, null)?.id).toBe(70_001);
    expect(findFavourite([tag(70_002, '')], favourite, 70_002)).toBeNull();
  });

  it('stays with the followed one of two equal names until it is silent', () => {
    expect(findFavourite([tag(1, 'Rebel', 200), tag(2, 'Rebel', 3000)], named('Rebel'), 2)?.id).toBe(2);
    expect(findFavourite([tag(1, 'Rebel', 200), tag(2, 'Rebel', 60_000)], named('Rebel'), 2)?.id).toBe(1);
  });
});

describe('tagTrend', () => {
  it('tells closer, away and steady apart', () => {
    expect(tagTrend(samples(-80, -80, -80, -80, -70, -66, -64, -62), 0)).toBe('closer');
    expect(tagTrend(samples(-60, -60, -60, -60, -70, -72, -74, -76), 0)).toBe('away');
    expect(tagTrend(samples(-60, -63, -59, -62, -61, -64, -60, -62), 0)).toBe('steady');
  });

  it('says nothing with too few measurements', () => {
    expect(tagTrend(samples(-60, -70), 0)).toBeNull();
    expect(tagTrend([], 0)).toBeNull();
  });
});

describe('distance', () => {
  it('gives a range that grows with a weaker signal', () => {
    expect(describeDistance(-50, -60)).toBe('within 1 m');
    expect(describeDistance(-60, -60)).toBe('within 2 m');
    expect(describeDistance(-75, -60)).toBe('about 2 to 6 m');
    expect(describeDistance(-100, -60)).toBe('more than 20 m');
  });

  it('calibrates on the average of the last seconds', () => {
    expect(calibrationLevel(samples(-60, -62, -64), 0)).toBe(-62);
    expect(calibrationLevel(samples(-60, -62), 0)).toBeNull();
  });
});
