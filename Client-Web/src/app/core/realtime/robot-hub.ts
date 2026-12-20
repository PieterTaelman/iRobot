import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Observable, Subject } from 'rxjs';
import { API_BASE_URL } from '../api/api-base-url';
import { RobotChangedEvent } from '../../features/robots/data-access/robot.models';

/** One shared SignalR connection to /hubs/robot for the whole app. */
@Injectable({ providedIn: 'root' })
export class RobotHub {
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly robotChanged$ = new Subject<RobotChangedEvent>();
  private connection?: HubConnection;

  readonly state = signal<HubConnectionState>(HubConnectionState.Disconnected);
  readonly robotChanged: Observable<RobotChangedEvent> = this.robotChanged$.asObservable();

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
    this.connection.onreconnecting(() => this.state.set(HubConnectionState.Reconnecting));
    this.connection.onreconnected(() => this.state.set(HubConnectionState.Connected));
    this.connection.onclose(() => this.state.set(HubConnectionState.Disconnected));

    try {
      await this.connection.start();
      this.state.set(HubConnectionState.Connected);
    } catch (error) {
      // The app still works over REST when realtime is unavailable.
      console.warn('RobotHub connection failed', error);
    }
  }
}
