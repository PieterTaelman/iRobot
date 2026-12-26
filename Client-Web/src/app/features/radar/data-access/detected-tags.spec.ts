import { HeardTag, describeTag, mergeReport, releaseCounters } from './detected-tags';

const tag = (id: number, name = '', heardAt = 0): HeardTag => ({ id, name, rssi: -70, heardAt });
const ids = (tags: HeardTag[]) => tags.map((t) => t.id);

describe('mergeReport', () => {
  it('keeps silent tags below the report, the newest first', () => {
    expect(ids(mergeReport([tag(1, '', 10), tag(2, '', 30), tag(3, '', 20)], [tag(1, '', 40)]))).toEqual([1, 2, 3]);
  });

  it('shows a tag with a new address once, but two reported tags of one brand both', () => {
    expect(ids(mergeReport([tag(1, 'Rebel')], [tag(2, 'Rebel')]))).toEqual([2]);
    expect(ids(mergeReport([], [tag(1, 'Rebel'), tag(2, 'Rebel')]))).toEqual([1, 2]);
  });

  it('remembers when a tag was first heard and its strongest signal, also under a new address', () => {
    const first = mergeReport([], [tag(1, 'Rebel', 10)]);
    const [merged] = mergeReport(first, [{ ...tag(2, 'Rebel', 90), rssi: -80 }]);
    expect(merged).toMatchObject({ id: 2, firstHeardAt: 10, heardAt: 90, strongest: -70, rssi: -80 });
  });

  it('drops the oldest when the list gets too long', () => {
    const many = Array.from({ length: 600 }, (_, i) => tag(i + 1, '', i));
    const merged = mergeReport(many, [tag(1000, '', 999)]);
    expect(merged).toHaveLength(500);
    expect(merged[0].id).toBe(1000);
    expect(merged[1].id).toBe(600);
  });
});

it('gives counters of old robot software a number that is not used again', () => {
  expect(ids(releaseCounters([tag(1), tag(-1), tag(2), tag(70_000)]))).toEqual([-2, -1, -3, 70_000]);
});

it('names a tag by its brand, or by its kind and a code', () => {
  expect(describeTag({ id: 70_001, name: 'Chipolo', model: 'accessory' })).toBe('Chipolo');
  expect(describeTag({ id: 70_001, name: '', model: 'airpods' })).toBe('AirPods 1171');
  expect(describeTag({ id: 3, name: '' })).toBe('Unknown tag');
});
