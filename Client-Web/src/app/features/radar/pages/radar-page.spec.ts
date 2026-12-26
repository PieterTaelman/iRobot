import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { robotLinkEvents } from '../../../core/robot-link/robot-link.events';
import { DetectedTag, TagScan } from '../../../core/robot-link/robot-link.models';
import { RadarPage } from './radar-page';

describe('RadarPage', () => {
  let fixture: ComponentFixture<RadarPage>;
  const sendTagScan = vi.fn();
  const add = vi.fn();
  const dog: DetectedTag = { id: 1, kind: 'dog', name: "Fresh 'n Rebel B.V.", rssi: -64, ageMs: 400 };

  const root = () => fixture.nativeElement as HTMLElement;
  const litRings = () => root().querySelectorAll('.irb-radar-lit').length;

  function receive(scan: Partial<TagScan>, robotId = 'bot-1'): void {
    TestBed.inject(Dispatcher).dispatch(
      robotLinkEvents.tagScanReceived({
        robotId,
        scan: { running: true, paused: false, problem: null, devices: [], ...scan },
      }),
    );
    fixture.detectChanges();
  }

  function setup(): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RobotLink, useValue: { mode: signal('relay'), sendTagScan } },
        { provide: ActiveRobotSession, useValue: { activeRobot: signal({ id: 'bot-1' }) } },
        { provide: MessageService, useValue: { add } },
      ],
    });
    fixture = TestBed.createComponent(RadarPage);
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    sendTagScan.mockReset().mockResolvedValue(undefined);
    add.mockReset();
    setup();
  });

  afterEach(() => vi.useRealTimers());

  it('lights the ring of the dog and lists everything that was detected', () => {
    receive({ devices: [dog, { id: 2, kind: 'unknown', name: '', rssi: -90, ageMs: 2000 }] });

    expect(litRings()).toBe(1);
    expect(root().querySelector('[role=img]')?.getAttribute('aria-label')).toContain("Close. Fresh 'n Rebel B.V.");
    const rows = Array.from(root().querySelectorAll('li')).map((li) => li.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Dog's tag");
    expect(rows[1]).toContain('Unknown tag');
  });

  it('never lights a ring for another tag and warns that no signal is not outside', () => {
    receive({ devices: [{ ...dog, kind: 'other', name: 'Chipolo' }] });

    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('No signal');
    expect(root().textContent).toContain('does not mean the dog is outside');
  });

  it('loses the dog after half a minute without a signal', () => {
    receive({ devices: [{ ...dog, ageMs: 240_000 }] });

    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('last heard 4 min ago');
  });

  it('lights nothing while paused, and drops old data when the robot goes silent', () => {
    receive({ paused: true, devices: [dog] });
    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('Paused');

    receive({ devices: [dog] });
    expect(litRings()).toBe(1);
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('No radar data');
  });

  it('keeps the detected tags after the scan stops, without lighting a ring', () => {
    receive({ devices: [dog] });
    receive({ running: false });
    vi.advanceTimersByTime(120_000);
    receive({ running: false });

    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('Bluetooth is off');
    const list = root().querySelector('[aria-label=Detected]')?.textContent;
    expect(list).toContain('Not live');
    expect(list).toContain("Fresh 'n Rebel B.V.");
    expect(list).toContain('Close');
    expect(list).toContain('2 min ago');
  });

  it('shows the list again after the app was closed, only for the same robot', () => {
    const reopen = () => {
      TestBed.resetTestingModule();
      setup();
      return root().textContent;
    };

    receive({ devices: [dog] });
    receive({ devices: [{ ...dog, id: 3, name: 'Chipolo', kind: 'other' }] }, 'bot-2');
    expect(reopen()).toContain("Fresh 'n Rebel B.V.");
    expect(root().textContent).not.toContain('Chipolo');
    localStorage.setItem('irb.radar.detected', 'broken');
    expect(reopen()).not.toContain('Detected');
  });

  it('keeps every tag that was heard until Reset, also in the next scan', () => {
    const airTag: DetectedTag = { id: 70_001, kind: 'unknown', name: '', model: 'airtag', rssi: -80, ageMs: 500 };
    const rows = () => Array.from(root().querySelectorAll('li')).map((li) => li.textContent);
    receive({ devices: [dog, airTag] });
    vi.advanceTimersByTime(40_000);
    receive({ devices: [{ ...dog, id: 2 }] });
    expect(rows()).toHaveLength(2);
    expect(rows()[1]).toContain('AirTag 1171');
    expect(rows()[1]).toContain('No signal');

    receive({ running: false });
    receive({ devices: [] });
    expect(rows()).toHaveLength(2);

    const reset = Array.from(root().querySelectorAll('button')).find((b) => b.textContent?.includes('Reset list'));
    reset?.click();
    // The robot still reports what it heard before the reset.
    vi.advanceTimersByTime(1000);
    receive({ devices: [{ ...airTag, ageMs: 5000 }] });
    expect(root().textContent).toContain('Nothing heard yet');
    receive({ devices: [airTag] });
    expect(rows()[0]).toContain('AirTag 1171');
  });

  it('follows a locked tag, tells its movement and gives meters after calibration', () => {
    const chipolo: DetectedTag = { id: 7, kind: 'other', name: 'Chipolo', rssi: -80, ageMs: 100 };
    const button = (label: string) =>
      Array.from(root().querySelectorAll('button')).find(
        (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label,
      );
    const walk = (...levels: number[]) => {
      for (const rssi of levels) {
        vi.advanceTimersByTime(2000);
        receive({ devices: [dog, { ...chipolo, rssi }] });
      }
    };
    receive({ devices: [dog, chipolo] });
    button('Lock Chipolo as favourite')?.click();

    walk(-80, -80, -80, -80, -68, -62, -60, -60);
    expect(root().querySelector('[role=img]')?.getAttribute('aria-label')).toContain('Very close. Chipolo');
    expect(root().textContent).toContain('Getting closer');
    expect(root().querySelector('li')?.textContent).toContain('Chipolo');
    expect(root().textContent).not.toContain('within');

    button('This is 1 m')?.click();
    walk(-80, -80, -80);
    expect(root().textContent).toMatch(/about \d+ to \d+ m/);
    expect(root().textContent).toContain('Moving away');

    // The dog's tag is still there, but it is not the locked one.
    receive({ devices: [dog] });
    vi.advanceTimersByTime(35_000);
    receive({ devices: [dog] });
    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('No signal');
  });

  it('locks a tag without a name on its address, but not with old robot software', () => {
    const unnamed: DetectedTag = { id: 2, kind: 'unknown', name: '', rssi: -66, ageMs: 500 };
    receive({ devices: [unnamed] });
    expect(root().querySelector('[aria-pressed]')).toBeNull();
    expect(root().textContent).toContain('Update the robot');

    receive({ devices: [{ ...unnamed, id: 70_001, model: 'accessory' }] });
    root().querySelector<HTMLButtonElement>('[aria-pressed]')?.click();
    receive({ devices: [{ ...unnamed, id: 70_001, model: 'accessory' }] });
    expect(litRings()).toBe(1);
    expect(root().textContent).toContain('Tracking Find My tag 1171');

    vi.advanceTimersByTime(35_000);
    receive({ devices: [] });
    expect(root().textContent).toContain('new Bluetooth address');
  });

  it('ignores another robot', () => {
    receive({ devices: [dog] }, 'bot-2');
    expect(litRings()).toBe(0);
  });

  it('starts the scan and tells when the robot did not get it', async () => {
    receive({ running: false });
    const button = root().querySelector('button');
    expect(button?.textContent).toContain('Start scanning');

    sendTagScan.mockRejectedValue(new Error('offline'));
    button?.click();
    fixture.detectChanges();
    expect(sendTagScan).toHaveBeenCalledExactlyOnceWith(true);
    expect(button?.disabled).toBe(true);

    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(add).toHaveBeenCalledOnce();
    expect(button?.disabled).toBe(false);
  });
});
