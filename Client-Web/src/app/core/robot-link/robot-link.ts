import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HubConnectionState } from '@microsoft/signalr';
import { Observable, Subject, Subscription } from 'rxjs';
import { RobotHub } from '../realtime/robot-hub';
import {
  LinkMode,
  RecordingClosedEvent,
  RecordingPointsEvent,
  DetectedTag,
  RobotSleepSettings,
  RobotTagScanEvent,
  RobotTelemetry,
  normalizeGeoPoints,
} from './robot-link.models';

/**
 * Picks the fastest link to the robot automatically:
 * 1. Direct WebSocket (wss://<directHost>/ws) on the home LAN for lowest latency.
 * 2. Automatic fallback to the SignalR relay through the home server (works over Tailscale).
 */
@Injectable({ providedIn: 'root' })
export class RobotLink {
  private readonly hub = inject(RobotHub);
  private readonly subs = new Subscription();

  private readonly telemetry$ = new Subject<RobotTelemetry>();
  private readonly recordedPoints$ = new Subject<RecordingPointsEvent>();
  private readonly recordingClosed$ = new Subject<RecordingClosedEvent>();
  private readonly tagScans$ = new Subject<RobotTagScanEvent>();
  private readonly modeChanged$ = new Subject<LinkMode>();

  private directSocket?: WebSocket;
  private activeRobotId = '';
  private seq = 0;

  readonly mode = signal<LinkMode>('offline');
  readonly latestTelemetry = signal<RobotTelemetry | null>(null);
  readonly activeRobot = signal<string>('');
  readonly lastError = signal<string | null>(null);

  readonly telemetry: Observable<RobotTelemetry> = this.telemetry$.asObservable();
  readonly recordedPoints: Observable<RecordingPointsEvent> = this.recordedPoints$.asObservable();
  readonly recordingClosed: Observable<RecordingClosedEvent> = this.recordingClosed$.asObservable();
  readonly tagScans: Observable<RobotTagScanEvent> = this.tagScans$.asObservable();
  readonly modeChanges: Observable<LinkMode> = this.modeChanged$.asObservable();

  constructor() {
    this.subs.add(
      this.hub.robotTelemetry.subscribe((ev) => {
        if (this.mode() === 'direct') {
          return;
        }
        if (!this.activeRobotId || ev.robotId === this.activeRobotId) {
          this.latestTelemetry.set(ev.telemetry);
          this.telemetry$.next(ev.telemetry);
          this.setMode('relay');
        }
      }),
    );
    this.subs.add(
      this.hub.recordingPoints.subscribe((ev) => {
        if (this.mode() === 'direct') {
          return;
        }
        if (!this.activeRobotId || ev.robotId === this.activeRobotId) {
          this.recordedPoints$.next(ev);
        }
      }),
    );
    this.subs.add(
      this.hub.recordingClosed.subscribe((ev) => {
        if (this.mode() === 'direct') {
          return;
        }
        if (!this.activeRobotId || ev.robotId === this.activeRobotId) {
          this.recordingClosed$.next(ev);
        }
      }),
    );
    this.subs.add(
      this.hub.robotTagScan.subscribe((ev) => {
        if (this.mode() !== 'direct' && ev.robotId === this.activeRobotId) {
          this.tagScans$.next(ev);
        }
      }),
    );

    inject(DestroyRef).onDestroy(() => {
      this.subs.unsubscribe();
      this.disconnectDirect();
    });
  }

  selectRobot(robotId: string, directHost: string | null, pairingToken: string | null): void {
    this.activeRobotId = robotId;
    this.activeRobot.set(robotId);
    this.lastError.set(null);

    if (directHost) {
      this.connectDirect(directHost, pairingToken ?? '');
    } else {
      this.disconnectDirect();
      this.setMode(this.hub.state() === HubConnectionState.Connected ? 'relay' : 'offline');
    }
  }

  connectDirect(host: string, pairingToken: string): void {
    this.disconnectDirect();
    const scheme = typeof location !== 'undefined' && location.protocol === 'http:' ? 'ws' : 'wss';
    const url = host.includes('://') ? host : `${scheme}://${host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.directSocket = ws;

      const fallbackTimer = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          ws.close();
          this.setMode(this.hub.state() === HubConnectionState.Connected ? 'relay' : 'offline');
        }
      }, 2000);

      ws.onopen = () => {
        clearTimeout(fallbackTimer);
        ws.send(JSON.stringify({ t: 'hello', token: pairingToken }));
        this.setMode('direct');
      };

      ws.onmessage = (event) => this.handleDirectMessage(String(event.data));

      ws.onerror = () => {
        clearTimeout(fallbackTimer);
        this.setMode(this.hub.state() === HubConnectionState.Connected ? 'relay' : 'offline');
      };

      ws.onclose = () => {
        clearTimeout(fallbackTimer);
        if (this.directSocket === ws) {
          this.directSocket = undefined;
          this.setMode(this.hub.state() === HubConnectionState.Connected ? 'relay' : 'offline');
        }
      };
    } catch {
      this.setMode(this.hub.state() === HubConnectionState.Connected ? 'relay' : 'offline');
    }
  }

  disconnectDirect(): void {
    if (this.directSocket) {
      this.directSocket.close();
      this.directSocket = undefined;
    }
  }

  sendDrive(left: number, right: number): void {
    const seq = ++this.seq;
    if (this.mode() === 'direct' && this.directSocket?.readyState === WebSocket.OPEN) {
      this.directSocket.send(JSON.stringify({ t: 'drive', l: Math.round(left), r: Math.round(right), seq }));
      return;
    }
    if (this.activeRobotId) {
      void this.hub.sendDrive(this.activeRobotId, Math.round(left), Math.round(right), seq);
    }
  }

  /** Uses both links: a direct link can still look open while the robot no longer hears it. */
  sendStop(): void {
    const direct = this.directSocket?.readyState === WebSocket.OPEN;
    if (direct) {
      this.directSocket?.send(JSON.stringify({ t: 'stop' }));
    }
    if (this.activeRobotId) {
      this.hub.stopRobot(this.activeRobotId).catch(() => {
        // The robot may be reachable over the direct link only.
        if (!direct) {
          this.lastError.set('The stop did not reach the robot');
        }
      });
    }
  }

  sendDock(): void {
    if (this.mode() === 'direct' && this.directSocket?.readyState === WebSocket.OPEN) {
      this.directSocket.send(JSON.stringify({ t: 'dock' }));
      return;
    }
    if (this.activeRobotId) {
      void this.hub.seekDock(this.activeRobotId);
    }
  }

  async sendMapping(command: string, kind: string | null = null, on: boolean | null = null): Promise<void> {
    if (this.mode() === 'direct' && this.directSocket?.readyState === WebSocket.OPEN) {
      if (command === 'rec.start') {
        this.directSocket.send(JSON.stringify({ t: command, kind: kind ?? 'boundary' }));
      } else if (command === 'rec.erase') {
        this.directSocket.send(JSON.stringify({ t: command, on: Boolean(on) }));
      } else {
        this.directSocket.send(JSON.stringify({ t: command }));
      }
      return;
    }
    if (this.activeRobotId) {
      await this.hub.sendMappingCommand(this.activeRobotId, command, kind, on);
    }
  }

  /** The robot answers with its new settings in the telemetry. */
  async sendSleepSettings({ awakeMinutes, minBatteryPercent }: RobotSleepSettings): Promise<void> {
    if (this.mode() === 'direct' && this.directSocket?.readyState === WebSocket.OPEN) {
      this.directSocket.send(JSON.stringify({ t: 'sleep.set', min: awakeMinutes, bat: minBatteryPercent }));
      return;
    }
    await this.hub.setSleepSettings(this.activeRobotId, awakeMinutes, minBatteryPercent);
  }

  /** Starts or stops the Bluetooth scan. The robot answers with a new tag scan. */
  async sendTagScan(on: boolean): Promise<void> {
    if (this.mode() === 'direct' && this.directSocket?.readyState === WebSocket.OPEN) {
      this.directSocket.send(JSON.stringify({ t: 'tag.scan', on }));
      return;
    }
    await this.hub.setTagScan(this.activeRobotId, on);
  }

  private setMode(next: LinkMode): void {
    if (this.mode() !== next) {
      this.mode.set(next);
      this.modeChanged$.next(next);
    }
  }

  private handleDirectMessage(raw: string): void {
    try {
      const msg = JSON.parse(raw) as Record<string, unknown>;
      switch (msg['t']) {
        case 'tele': {
          const pose = (msg['pose'] as number[]) ?? [0, 0, 0];
          const wheels = (msg['wheels'] as number[]) ?? [0, 0];
          const sleep = msg['sleep'] as Record<string, unknown> | undefined;
          const tele: RobotTelemetry = {
            x: pose[0] ?? 0,
            y: pose[1] ?? 0,
            theta: pose[2] ?? 0,
            leftWheel: wheels[0] ?? 0,
            rightWheel: wheels[1] ?? 0,
            batteryPercent: Number(msg['bat'] ?? 0),
            oiMode: String(msg['oi'] ?? 'unknown'),
            bump: Number(msg['bump'] ?? 0),
            cliff: Number(msg['cliff'] ?? 0),
            wheelDrop: Number(msg['drop'] ?? 0),
            run: null,
            recording: msg['rec']
              ? {
                  kind: String((msg['rec'] as Record<string, unknown>)['kind'] ?? 'none'),
                  pointCount: Number((msg['rec'] as Record<string, unknown>)['n'] ?? 0),
                  closable: Boolean((msg['rec'] as Record<string, unknown>)['closable']),
                }
              : null,
            sleep: sleep ? { awakeMinutes: Number(sleep['min']), minBatteryPercent: Number(sleep['bat']) } : null,
            timestamp: new Date().toISOString(),
          };
          this.latestTelemetry.set(tele);
          this.telemetry$.next(tele);
          break;
        }
        case 'rec.pts': {
          this.recordedPoints$.next({
            robotId: this.activeRobotId,
            from: Number(msg['from'] ?? 0),
            pts: normalizeGeoPoints(msg['pts']),
          });
          break;
        }
        case 'rec.closed': {
          this.recordingClosed$.next({
            robotId: this.activeRobotId,
            kind: String(msg['kind'] ?? 'boundary'),
            poly: normalizeGeoPoints(msg['poly']),
          });
          break;
        }
        case 'tag': {
          const devices = Array.isArray(msg['devices']) ? (msg['devices'] as Record<string, unknown>[]) : [];
          this.tagScans$.next({
            robotId: this.activeRobotId,
            scan: {
              running: msg['running'] === true,
              paused: msg['paused'] === true,
              problem: typeof msg['problem'] === 'string' ? msg['problem'] : null,
              devices: devices.map((d) => ({
                id: Number(d['id']),
                name: String(d['name'] ?? ''),
                rssi: Number(d['rssi']),
                ageMs: Number(d['age']),
                model: (d['model'] as DetectedTag['model']) ?? null,
                address: typeof d['mac'] === 'string' ? d['mac'] : null,
                battery: typeof d['bat'] === 'number' ? d['bat'] : null,
                away: typeof d['away'] === 'boolean' ? d['away'] : null,
              })),
            },
          });
          break;
        }
        case 'busy':
        case 'error':
          this.lastError.set(String(msg['msg'] ?? 'Robot rejected command'));
          break;
      }
    } catch {
      // Ignore malformed frame.
    }
  }
}
