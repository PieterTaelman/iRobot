import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { robotHubEvents } from '../../../core/realtime/robot-hub.events';
import { RobotScreen } from '../../../core/robot-link/robot-link.models';
import { RobotScreenView } from './robot-screen-view';

describe('RobotScreenView', () => {
  let fixture: ComponentFixture<RobotScreenView>;
  let dispatcher: Dispatcher;

  const item = { x: 0, y: 180, width: 320, height: 60, radius: 0, font: 0, color: '#ffffff', text: null };
  const screen: RobotScreen = {
    width: 320,
    height: 240,
    background: '#000000',
    items: [
      { ...item, kind: 'fill', radius: 8, color: '#d01818' },
      { ...item, kind: 'center', x: 160, y: 210, width: 120, height: 0, font: 2, text: 'STOP' },
    ],
  };

  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(RobotScreenView);
    fixture.componentRef.setInput('robotId', 'bot-1');
    dispatcher = TestBed.inject(Dispatcher);
    fixture.detectChanges();
  });

  it('draws the screen of its own robot only', () => {
    dispatcher.dispatch(robotHubEvents.robotScreen({ robotId: 'bot-2', screen }));
    fixture.detectChanges();
    expect(element().querySelector('svg')).toBeNull();

    dispatcher.dispatch(robotHubEvents.robotScreen({ robotId: 'bot-1', screen }));
    fixture.detectChanges();
    expect(element().querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 320 240');
    expect(element().querySelectorAll('svg rect').length).toBe(2);
    expect(element().querySelector('svg text')?.textContent?.trim()).toBe('STOP');
  });

  it('removes the picture when the robot disconnects', () => {
    dispatcher.dispatch(robotHubEvents.robotScreen({ robotId: 'bot-1', screen }));
    dispatcher.dispatch(
      robotHubEvents.robotConnectionChanged({ robotId: 'bot-1', connected: false, timestamp: '2026-12-23T20:00:00Z' }),
    );
    fixture.detectChanges();
    expect(element().querySelector('svg')).toBeNull();
    expect(element().textContent).toContain('No picture yet');
  });
});
