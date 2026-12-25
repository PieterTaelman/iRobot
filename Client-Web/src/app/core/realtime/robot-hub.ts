import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Observable, Subject } from 'rxjs';
import { API_BASE_URL } from '../api/api-base-url';
import { RobotChangedEvent } from '../../features/robots/data-access/robot.models';
import {
  MapChangedEvent,
  RecordingClosedEvent,
  RecordingPointsEvent,
  RobotConnectionEvent,
  RobotLogEvent,
  RobotScreenEvent,
  RobotTagScanEvent,
  RobotTelemetryEvent,
  RunStatusChangedEvent,
  normalizeGeoPoints,
} from '../robot-link/robot-link.models';

interface RawPointPayload {
  robotId: string;
  from: number;
  pts: readonly unknown[] | null | undefined;
}

interface RawClosedPayload {
  robotId: string;
  kind: string;
  poly: readonly unknown[] | null | undefined;
}

/** One shared SignalR connection to /hubs/robot for live pushes and remote-control relay. */
@Injectable({ providedIn: 'root' })
export class RobotHub {
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly robotChanged$ = new Subject<RobotChangedEvent>();
  private readonly robotConnectionChanged$ = new Subject<RobotConnectionEvent>();
  private readonly robotTelemetry$ = new Subject<RobotTelemetryEvent>();
  private readonly mapChanged$ = new Subject<MapChangedEvent>();
  private readonly runStatusChanged$ = new Subject<RunStatusChangedEvent>();
  private readonly recordingPoints$ = new Subject<RecordingPointsEvent>();
  private readonly recordingClosed$ = new Subject<RecordingClosedEvent>();
  private readonly robotEvent$ = new Subject<RobotLogEvent>();
  private readonly robotScreen$ = new Subject<RobotScreenEvent>();
  private readonly robotTagScan$ = new Subject<RobotTagScanEvent>();
  private connection?: HubConnection;

  readonly state = signal<HubConnectionState>(HubConnectionState.Disconnected);
  readonly robotChanged: Observable<RobotChangedEvent> = this.robotChanged$.asObservable();
  readonly robotConnectionChanged: Observable<RobotConnectionEvent> = this.robotConnectionChanged$.asObservable();
  readonly robotTelemetry: Observable<RobotTelemetryEvent> = this.robotTelemetry$.asObservable();
  readonly mapChanged: Observable<MapChangedEvent> = this.mapChanged$.asObservable();
  readonly runStatusChanged: Observable<RunStatusChangedEvent> = this.runStatusChanged$.asObservable();
  readonly recordingPoints: Observable<RecordingPointsEvent> = this.recordingPoints$.asObservable();
  readonly recordingClosed: Observable<RecordingClosedEvent> = this.recordingClosed$.asObservable();
  readonly robotEvent: Observable<RobotLogEvent> = this.robotEvent$.asObservable();
  readonly robotScreen: Observable<RobotScreenEvent> = this.robotScreen$.asObservable();
  readonly robotTagScan: Observable<RobotTagScanEvent> = this.robotTagScan$.asObservable();

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.connection?.stop());
  }

  async start(): Promise<void> {
    if (this.connection) {
      return;
    }

    this.connection = new HubConnectionBuilder()
      .withUrl(`${this.baseUrl}/hubs/robot`)
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    this.connection.on('robotChanged', (event: RobotChangedEvent) => this.robotChanged$.next(event));
    this.connection.on('robotConnectionChanged', (event: RobotConnectionEvent) =>
      this.robotConnectionChanged$.next(event),
    );
    this.connection.on('robotTelemetry', (event: RobotTelemetryEvent) => this.robotTelemetry$.next(event));
    this.connection.on('mapChanged', (event: MapChangedEvent) => this.mapChanged$.next(event));
    this.connection.on('runStatusChanged', (event: RunStatusChangedEvent) => this.runStatusChanged$.next(event));
    this.connection.on('recordingPoints', (raw: RawPointPayload) =>
      this.recordingPoints$.next({
        robotId: raw.robotId,
        from: raw.from,
        pts: normalizeGeoPoints(raw.pts),
      }),
    );
    this.connection.on('recordingClosed', (raw: RawClosedPayload) =>
      this.recordingClosed$.next({
        robotId: raw.robotId,
        kind: raw.kind,
        poly: normalizeGeoPoints(raw.poly),
      }),
    );
    this.connection.on('robotEvent', (event: RobotLogEvent) => this.robotEvent$.next(event));
    this.connection.on('robotScreen', (event: RobotScreenEvent) => this.robotScreen$.next(event));
    this.connection.on('robotTagScan', (event: RobotTagScanEvent) => this.robotTagScan$.next(event));

    this.connection.onreconnecting(() => this.state.set(HubConnectionState.Reconnecting));
    this.connection.onreconnected(() => this.state.set(HubConnectionState.Connected));
    this.connection.onclose(() => this.state.set(HubConnectionState.Disconnected));

    try {
      await this.connection.start();
      this.state.set(HubConnectionState.Connected);
    } catch (error) {
      console.warn('RobotHub connection failed', error);
    }
  }

  async sendDrive(robotId: string, left: number, right: number, seq: number): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SendDrive', robotId, left, right, seq);
    }
  }

  async stopRobot(robotId: string): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('StopRobot', robotId);
    }
  }

  async seekDock(robotId: string): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SeekDock', robotId);
    }
  }

  async setSleepSettings(robotId: string, awakeMinutes: number, minBatteryPercent: number): Promise<void> {
    if (this.connection?.state !== HubConnectionState.Connected) {
      throw new Error('No connection to the server');
    }
    await this.connection.invoke('SetSleepSettings', robotId, awakeMinutes, minBatteryPercent);
  }

  async setTagScan(robotId: string, on: boolean): Promise<void> {
    if (this.connection?.state !== HubConnectionState.Connected) {
      throw new Error('No connection to the server');
    }
    await this.connection.invoke('SetTagScan', robotId, on);
  }

  async sendMappingCommand(
    robotId: string,
    command: string,
    kind: string | null = null,
    on: boolean | null = null,
  ): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SendMappingCommand', robotId, command, kind, on);
    }
  }
}
