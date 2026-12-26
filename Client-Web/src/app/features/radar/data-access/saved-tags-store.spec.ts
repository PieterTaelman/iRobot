import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { DetectedTag } from '../../../core/robot-link/robot-link.models';
import { radarPageEvents } from './radar.events';
import { SavedTagsStore } from './saved-tags-store';

describe('SavedTagsStore', () => {
  const robotId = 'bot-1';
  const chipolo: DetectedTag = { id: 4, name: 'Chipolo', rssi: -70, ageMs: 100 };
  const rebel: DetectedTag = { ...chipolo, id: 5, name: 'Rebel', rssi: -40 };

  const dispatch = (event: Parameters<Dispatcher['dispatch']>[0]) => TestBed.inject(Dispatcher).dispatch(event);
  const ref = (tag: DetectedTag, label = tag.name) => ({ id: tag.id, name: tag.name, label });
  const track = (tag: DetectedTag, label?: string) =>
    dispatch(radarPageEvents.tagTracked({ robotId, tag: ref(tag, label) }));
  const star = (tag: DetectedTag, on = true, label?: string) =>
    dispatch(radarPageEvents.favouriteSwitched({ robotId, tag: ref(tag, label), on }));
  const receive = (devices: DetectedTag[], running = true) =>
    dispatch(robotLinkEvents.tagScanReceived({ robotId, scan: { running, paused: false, problem: null, devices } }));
  const saved = () => TestBed.inject(SavedTagsStore).saved()[robotId];
  const onDisk = () => JSON.parse(localStorage.getItem('irb.radar.favourites') ?? '{}') as unknown;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('follows only the tracked tag, also under a new address', () => {
    const store = TestBed.inject(SavedTagsStore);
    track(chipolo);
    receive([chipolo, rebel]);
    vi.advanceTimersByTime(2000);
    receive([{ ...chipolo, id: 9, rssi: -60 }]);

    expect(store.samples().map((sample) => sample.rssi)).toEqual([-70, -60]);
    expect(store.trackedId()).toBe(9);
  });

  it('counts one measurement once, and forgets the number of the tag when the scan stops', () => {
    const store = TestBed.inject(SavedTagsStore);
    track(chipolo);
    receive([chipolo]);
    vi.advanceTimersByTime(1000);
    receive([{ ...chipolo, ageMs: 1100 }]);
    expect(store.samples()).toHaveLength(1);

    receive([], false);
    expect(store.trackedId()).toBeNull();
    expect(store.samples()).toHaveLength(1);
  });

  it('keeps several favourites, whatever is tracked', () => {
    const store = TestBed.inject(SavedTagsStore);
    const favourites = () =>
      saved()
        ?.filter((tag) => tag.favourite)
        .map((tag) => tag.name);
    star(chipolo);
    star(rebel);
    track(rebel);
    receive([rebel]);
    track(rebel);
    expect(store.samples()).toHaveLength(1);

    track(chipolo);
    expect(store.samples()).toHaveLength(0);
    expect(
      saved()
        ?.filter((tag) => tag.tracked)
        .map((tag) => tag.name),
    ).toEqual(['Chipolo']);
    dispatch(radarPageEvents.trackingStopped(robotId));
    expect(favourites()).toEqual(['Chipolo', 'Rebel']);

    star(chipolo, false);
    expect(saved()).toHaveLength(1);
    expect(onDisk()).toEqual(store.saved());
  });

  it('remembers the calibration of a tag while another one is tracked', () => {
    TestBed.inject(SavedTagsStore);
    track(chipolo);
    dispatch(radarPageEvents.trackedCalibrated({ robotId, rssiAtOneMeter: -61 }));
    track(rebel);
    track(chipolo);
    expect(saved()).toEqual([{ name: 'Chipolo', rssiAtOneMeter: -61, favourite: false, tracked: true }]);
  });

  it('finds a tag without a name by its address, and by its name as soon as it tells one', () => {
    const store = TestBed.inject(SavedTagsStore);
    const unnamed: DetectedTag = { ...chipolo, id: 70_001, name: '' };
    star(chipolo);
    track(unnamed, 'AirTag 1171');
    receive([unnamed]);
    expect(store.samples()).toHaveLength(1);

    receive([{ ...unnamed, name: 'Chipolo' }]);
    expect(saved()).toEqual([{ name: 'Chipolo', rssiAtOneMeter: null, favourite: true, tracked: true }]);
    expect(onDisk()).toEqual(store.saved());

    vi.advanceTimersByTime(2000);
    receive([{ ...chipolo, id: 80_000 }]);
    expect(store.trackedId()).toBe(80_000);
  });

  it('takes over the one favourite of the previous version', () => {
    localStorage.setItem('irb.radar.favourites', '{"bot-1":{"name":"Rebel","rssiAtOneMeter":-58}}');
    expect(TestBed.inject(SavedTagsStore).saved()).toEqual({
      'bot-1': [{ name: 'Rebel', rssiAtOneMeter: -58, favourite: true, tracked: true }],
    });
  });
});
