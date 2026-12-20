import { TestBed } from '@angular/core/testing';
import { HubConnectionState } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { RobotHub } from '../realtime/robot-hub';
import { RobotLink } from './robot-link';

describe('RobotLink', () => {
  it('falls back to relay when direct host is omitted', () => {
    const mockHub = {
      state: () => HubConnectionState.Connected,
      robotTelemetry: new Subject(),
      recordingPoints: new Subject(),
      recordingClosed: new Subject(),
      sendDrive: vi.fn().mockResolvedValue(undefined),
      stopRobot: vi.fn().mockResolvedValue(undefined),
      seekDock: vi.fn().mockResolvedValue(undefined),
      sendMappingCommand: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: RobotHub, useValue: mockHub }],
    });

    const link = TestBed.inject(RobotLink);
    link.selectRobot('bot-1', null, null);
    expect(link.mode()).toBe('relay');

    link.sendDrive(120, 120);
    expect(mockHub.sendDrive).toHaveBeenCalledWith('bot-1', 120, 120, 1);

    link.sendStop();
    expect(mockHub.stopRobot).toHaveBeenCalledWith('bot-1');
  });
});
