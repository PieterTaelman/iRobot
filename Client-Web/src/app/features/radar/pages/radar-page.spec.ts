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

  beforeEach(() => {
    vi.useFakeTimers();
    sendTagScan.mockReset().mockResolvedValue(undefined);
    add.mockReset();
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
