import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { DetectedTag } from '../../../core/robot-link/robot-link.models';
import { FavouriteTagStore } from './favourite-tag-store';
import { radarPageEvents } from './radar.events';

describe('FavouriteTagStore', () => {
  const chipolo: DetectedTag = { id: 4, kind: 'other', name: 'Chipolo', rssi: -70, ageMs: 100 };

  const dispatch = (event: Parameters<Dispatcher['dispatch']>[0]) => TestBed.inject(Dispatcher).dispatch(event);
  function receive(devices: DetectedTag[], running = true, robotId = 'bot-1'): void {
    dispatch(robotLinkEvents.tagScanReceived({ robotId, scan: { running, paused: false, problem: null, devices } }));
  }

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('follows only the favourite, also under a new address', () => {
    const store = TestBed.inject(FavouriteTagStore);
    dispatch(radarPageEvents.favouriteLocked({ robotId: 'bot-1', name: 'Chipolo', tagId: 4 }));
    receive([chipolo, { ...chipolo, id: 5, name: 'Other', rssi: -40 }]);
    vi.advanceTimersByTime(2000);
    receive([{ ...chipolo, id: 9, rssi: -60 }]);

    expect(store.samples().map((sample) => sample.rssi)).toEqual([-70, -60]);
    expect(store.followedId()).toBe(9);
  });

  it('counts one measurement once, and forgets the number of the tag when the scan stops', () => {
    const store = TestBed.inject(FavouriteTagStore);
    dispatch(radarPageEvents.favouriteLocked({ robotId: 'bot-1', name: 'Chipolo', tagId: 4 }));
    receive([chipolo]);
    vi.advanceTimersByTime(1000);
    receive([{ ...chipolo, ageMs: 1100 }]);
    expect(store.samples()).toHaveLength(1);

    receive([], false);
    expect(store.followedId()).toBeNull();
    expect(store.samples()).toHaveLength(1);
  });

  it('remembers the favourite and its calibration per robot', () => {
    TestBed.inject(FavouriteTagStore);
    dispatch(radarPageEvents.favouriteLocked({ robotId: 'bot-1', name: 'Chipolo', tagId: 4 }));
    dispatch(radarPageEvents.favouriteCalibrated({ robotId: 'bot-1', rssiAtOneMeter: -61 }));

    TestBed.resetTestingModule();
    const reopened = TestBed.inject(FavouriteTagStore);
    expect(reopened.favourites()).toEqual({ 'bot-1': { name: 'Chipolo', rssiAtOneMeter: -61 } });

    dispatch(radarPageEvents.favouriteReleased('bot-1'));
    receive([chipolo]);
    expect(reopened.samples()).toEqual([]);
  });
});
