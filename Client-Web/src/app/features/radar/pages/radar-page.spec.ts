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
  const rebel: DetectedTag = { id: 1, name: "Fresh 'n Rebel B.V.", rssi: -64, ageMs: 400 };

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

  it('lights the ring of a tag with a brand and lists everything that was detected', () => {
    receive({ devices: [rebel, { id: 2, name: '', rssi: -90, ageMs: 2000 }] });

    expect(litRings()).toBe(1);
    expect(root().querySelector('[role=img]')?.getAttribute('aria-label')).toContain("Close. Fresh 'n Rebel B.V.");
    const rows = Array.from(root().querySelectorAll('li')).map((li) => li.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Fresh 'n Rebel B.V.");
    expect(rows[1]).toContain('Unknown tag');
  });

  it('shows the strongest tag without a favourite, and a tag with a brand before a phone', () => {
    const phone: DetectedTag = { id: 5, name: '', rssi: -40, ageMs: 100, model: 'apple' };
    const label = () => root().querySelector('[role=img]')?.getAttribute('aria-label');
    receive({ devices: [phone, { ...rebel, rssi: -80 }, { ...rebel, id: 2, name: 'Chipolo' }] });
    expect(label()).toContain('Close. Chipolo');

    receive({ devices: [] });
    vi.advanceTimersByTime(35_000);
    receive({ devices: [phone] });
    expect(label()).toContain('Very close. Apple');
  });

  it('says that nothing is nearby after half a minute without a signal', () => {
    receive({ devices: [{ ...rebel, ageMs: 240_000 }] });

    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('Nothing nearby');
    expect(root().querySelector('li')?.textContent).toContain('4 min ago');
  });

  it('opens the details of a device, keeps them live and can track it', () => {
    const dialog = () => root().querySelector('[role=dialog]');
    const press = (text: string) =>
      Array.from(root().querySelectorAll('button'))
        .find((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === text)
        ?.click();
    const tag: DetectedTag = {
      ...rebel,
      id: 70_001,
      model: 'accessory',
      address: 'D4:12:AB:00:11:22',
      battery: 2,
      away: true,
    };
    receive({ devices: [tag] });
    press("Details of Fresh 'n Rebel B.V.");
    vi.advanceTimersByTime(60_000);
    receive({ devices: [{ ...tag, rssi: -80 }] });

    const text = dialog()?.textContent;
    for (const part of ['Find My tag', 'Further', '-80 dBm', '-64 dBm', '1 min ago', 'Low', 'Not nearby', tag.address])
      expect(text).toContain(part);
    expect(text).not.toContain('Distance');

    expect(root().textContent).not.toContain('Tracking');
    press('Track on the radar');
    fixture.detectChanges();
    expect(root().textContent).toContain("Tracking Fresh 'n Rebel B.V.");
    press('Stop tracking');
    fixture.detectChanges();
    expect(root().textContent).not.toContain('Tracking');
    press('Close');
    fixture.detectChanges();
    expect(dialog()).toBeNull();
  });

  it('lights nothing while paused, and drops old data when the robot goes silent', () => {
    receive({ paused: true, devices: [rebel] });
    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('Paused');

    receive({ devices: [rebel] });
    expect(litRings()).toBe(1);
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('No radar data');
  });

  it('keeps the detected tags after the scan stops, without lighting a ring', () => {
    receive({ devices: [rebel] });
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

    receive({ devices: [rebel] });
    receive({ devices: [{ ...rebel, id: 3, name: 'Chipolo' }] }, 'bot-2');
    expect(reopen()).toContain("Fresh 'n Rebel B.V.");
    expect(root().textContent).not.toContain('Chipolo');
    localStorage.setItem('irb.radar.detected', 'broken');
    expect(reopen()).not.toContain('Detected');
  });

  it('keeps every tag that was heard until Reset, also in the next scan', () => {
    const airTag: DetectedTag = { id: 70_001, name: '', model: 'airtag', rssi: -80, ageMs: 500 };
    const rows = () => Array.from(root().querySelectorAll('li')).map((li) => li.textContent);
    receive({ devices: [rebel, airTag] });
    vi.advanceTimersByTime(40_000);
    receive({ devices: [{ ...rebel, id: 2 }] });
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

  it('follows the tapped tag, tells its movement and gives meters after calibration', () => {
    const chipolo: DetectedTag = { id: 7, name: 'Chipolo', rssi: -80, ageMs: 100 };
    const button = (label: string) =>
      Array.from(root().querySelectorAll('button')).find(
        (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label,
      );
    const walk = (...levels: number[]) => {
      for (const rssi of levels) {
        vi.advanceTimersByTime(2000);
        receive({ devices: [rebel, { ...chipolo, rssi }] });
      }
    };
    receive({ devices: [rebel, chipolo] });
    button('Track Chipolo')?.click();
    fixture.detectChanges();
    expect(root().querySelector('[role=dialog]')).toBeNull();

    walk(-80, -80, -80, -80, -68, -62, -60, -60);
    expect(root().querySelector('[role=img]')?.getAttribute('aria-label')).toContain('Very close. Chipolo');
    expect(root().textContent).toContain('Getting closer');
    expect(root().querySelector('[aria-current]')?.textContent).toContain('Chipolo');
    expect(root().textContent).not.toContain('within');

    button('This is 1 m')?.click();
    walk(-80, -80, -80);
    expect(root().textContent).toMatch(/about \d+ to \d+ m/);
    expect(root().textContent).toContain('Moving away');

    // The other tag is still there, but it is not the tracked one.
    receive({ devices: [rebel] });
    vi.advanceTimersByTime(35_000);
    receive({ devices: [rebel] });
    expect(litRings()).toBe(0);
    expect(root().textContent).toContain('No signal');
  });

  it('tracks a tag without a name on its address, but not with old robot software', () => {
    const unnamed: DetectedTag = { id: 2, name: '', rssi: -66, ageMs: 500 };
    receive({ devices: [unnamed] });
    expect(root().querySelector('[aria-pressed]')).toBeNull();
    root().querySelector<HTMLButtonElement>('li button')?.click();
    fixture.detectChanges();
    expect(root().querySelector('[role=dialog]')?.textContent).toContain('Update the robot');

    receive({ devices: [{ ...unnamed, id: 70_001, model: 'accessory' }] });
    root().querySelector<HTMLButtonElement>('li button')?.click();
    receive({ devices: [{ ...unnamed, id: 70_001, model: 'accessory' }] });
    expect(litRings()).toBe(1);
    expect(root().textContent).toContain('Tracking Find My tag 1171');

    vi.advanceTimersByTime(35_000);
    receive({ devices: [] });
    expect(root().textContent).toContain('new Bluetooth address');
  });

  it('puts several favourites on top without tracking them', () => {
    const tags = ['Chipolo', 'Eufy', 'Tile'].map((name, i): DetectedTag => ({ ...rebel, id: i + 1, name }));
    const names = () => Array.from(root().querySelectorAll('li .truncate')).map((el) => el.textContent?.trim());
    const star = (name: string) => {
      root().querySelector<HTMLButtonElement>(`[aria-label="${name} as favourite"]`)?.click();
      fixture.detectChanges();
    };
    receive({ devices: tags });
    star('Eufy');
    star('Tile');
    expect(names()).toEqual(['Eufy', 'Tile', 'Chipolo']);
    expect(root().querySelectorAll('[aria-pressed=true]')).toHaveLength(2);
    expect(root().textContent).not.toContain('Tracking');

    star('Eufy');
    expect(names()).toEqual(['Tile', 'Chipolo', 'Eufy']);
  });

  it('ignores another robot', () => {
    receive({ devices: [rebel] }, 'bot-2');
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
