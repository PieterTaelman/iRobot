import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dispatcher } from '@ngrx/signals/events';
import { MessageService } from '@openng/optimus-ui/api';
import { ActiveRobotSession } from '../../../core/robot-link/active-robot-session';
import { RobotLink } from '../../../core/robot-link/robot-link';
import { RobotSleepSettings } from '../../../core/robot-link/robot-link.models';
import { RobotFirmwareUpdate } from '../../robots/components/robot-firmware-update';
import { AppSettingsStore } from '../data-access/app-settings-store';
import { settingsPageEvents } from '../data-access/settings.events';
import { ThemePreference, TurnSensitivity } from '../data-access/settings.models';

/** Grouped Navimow-style app settings page including the persisted Direct pairing token. */
@Component({
  selector: 'irb-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, RobotFirmwareUpdate],
  template: `
    <section class="irb-page">
      <div class="flex items-center justify-between gap-3">
        <h1 class="irb-page-title">Settings</h1>
        @if (session.activeRobot(); as bot) {
          <span class="irb-chip is-accent">{{ bot.name }}</span>
        }
      </div>

      @if (session.activeRobot(); as bot) {
        <irb-robot-firmware-update [robotId]="bot.id" [allowFile]="false" />
      }

      <!-- Direct LAN connection & pairing token -->
      <div class="irb-card flex flex-col gap-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="m-0 text-sm font-bold text-irb-text">Direct LAN connection</h2>
            <p class="m-0 mt-0.5 text-xs text-irb-muted">
              Used for low-latency <code>wss://</code> driving on your home Wi-Fi.
            </p>
          </div>
          <span class="irb-chip" [class.is-ok]="link.mode() === 'direct'">
            {{ link.mode() }}
          </span>
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="direct-pairing-token" class="text-xs font-semibold text-irb-text">Direct pairing token</label>
          <div class="flex gap-2">
            <input
              id="direct-pairing-token"
              [type]="showToken() ? 'text' : 'password'"
              class="min-h-12 flex-1 rounded-xl border border-irb-border bg-irb-subtle/50 px-3 text-sm text-irb-text"
              placeholder="Enter M5 direct pairing token"
              [ngModel]="tokenDraft()"
              (ngModelChange)="tokenDraft.set($event)"
            />
            <button
              type="button"
              class="irb-touch cursor-pointer rounded-xl border border-irb-border bg-irb-panel px-3 text-xs font-semibold text-irb-text"
              [attr.aria-label]="showToken() ? 'Hide pairing token' : 'Show pairing token'"
              (click)="showToken.set(!showToken())"
            >
              {{ showToken() ? 'Hide' : 'Show' }}
            </button>
          </div>
          <div class="flex items-center gap-2 pt-1">
            <button type="button" class="irb-btn-primary min-h-12 flex-1 text-sm" (click)="saveToken()">
              Save token
            </button>
            @if (settings.hasPairingToken()) {
              <button
                type="button"
                class="irb-touch cursor-pointer rounded-xl border border-irb-border bg-irb-panel px-4 text-xs font-semibold text-irb-danger"
                (click)="clearToken()"
              >
                Clear
              </button>
            }
          </div>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-irb-border pt-3">
          <div>
            <div class="text-sm font-semibold text-irb-text">Prefer direct LAN</div>
            <div class="text-xs text-irb-muted">Auto-falls back to server relay when away from home.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Prefer direct LAN"
            [attr.aria-checked]="settings.preferDirectConnection()"
            class="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-0 transition-colors"
            [class.bg-irb-accent]="settings.preferDirectConnection()"
            [class.bg-slate-300]="!settings.preferDirectConnection()"
            (click)="togglePreferDirect()"
          >
            <span
              class="inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform"
              [class.translate-x-7]="settings.preferDirectConnection()"
              [class.translate-x-1]="!settings.preferDirectConnection()"
            ></span>
          </button>
        </div>

        @if (session.activeRobot(); as bot) {
          <div class="flex items-center justify-between rounded-xl bg-irb-subtle px-3 py-2 text-xs">
            <span class="text-irb-muted">Direct host</span>
            <span class="font-semibold text-irb-text">{{ bot.directHost || 'Relay only' }}</span>
          </div>
        }
      </div>

      <!-- Remote driving preferences -->
      <div class="irb-card flex flex-col gap-4">
        <h2 class="m-0 text-sm font-bold text-irb-text">Remote driving</h2>

        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-semibold text-irb-text">Max speed ceiling</span>
            <span class="irb-chip is-accent tabular-nums">{{ session.effectiveMaxDriveSpeed() }} mm/s</span>
          </div>

          <div class="flex items-center justify-between gap-3">
            <span class="text-xs text-irb-muted">Use robot default ({{ activeRobotMaxSpeed() }} mm/s)</span>
            <button
              type="button"
              role="switch"
              aria-label="Use robot default max speed"
              [attr.aria-checked]="settings.maxSpeedOverrideMmPerSec() === null"
              class="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-0 transition-colors"
              [class.bg-irb-accent]="settings.maxSpeedOverrideMmPerSec() === null"
              [class.bg-slate-300]="settings.maxSpeedOverrideMmPerSec() !== null"
              (click)="toggleDefaultSpeed()"
            >
              <span
                class="inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform"
                [class.translate-x-6]="settings.maxSpeedOverrideMmPerSec() === null"
                [class.translate-x-1]="settings.maxSpeedOverrideMmPerSec() !== null"
              ></span>
            </button>
          </div>

          @if (settings.maxSpeedOverrideMmPerSec(); as override) {
            <label for="max-speed-override" class="sr-only">Custom max speed override</label>
            <input
              id="max-speed-override"
              type="range"
              min="80"
              max="300"
              step="10"
              class="accent-irb-accent"
              [ngModel]="override"
              (ngModelChange)="setMaxSpeedOverride(+$event)"
            />
          }
        </div>

        <div class="flex flex-col gap-2 border-t border-irb-border pt-3">
          <span class="text-sm font-semibold text-irb-text">Steering sensitivity</span>
          <div class="grid grid-cols-3 gap-1 rounded-xl bg-irb-subtle p-1">
            @for (opt of sensitivityOptions; track opt.value) {
              <button
                type="button"
                class="irb-touch min-h-10 cursor-pointer rounded-lg border-0 text-xs font-semibold transition-colors"
                [class.bg-irb-panel]="settings.turnSensitivity() === opt.value"
                [class.text-irb-accent]="settings.turnSensitivity() === opt.value"
                [class.shadow-sm]="settings.turnSensitivity() === opt.value"
                [class.bg-transparent]="settings.turnSensitivity() !== opt.value"
                [class.text-irb-muted]="settings.turnSensitivity() !== opt.value"
                (click)="setSensitivity(opt.value)"
              >
                {{ opt.label }}
              </button>
            }
          </div>
        </div>

        <div class="flex flex-col gap-2 border-t border-irb-border pt-3">
          <span class="text-sm font-semibold text-irb-text">Joystick deadzone</span>
          <div class="grid grid-cols-3 gap-1 rounded-xl bg-irb-subtle p-1">
            @for (dz of deadzoneOptions; track dz) {
              <button
                type="button"
                class="irb-touch min-h-10 cursor-pointer rounded-lg border-0 text-xs font-semibold transition-colors"
                [class.bg-irb-panel]="isDeadzone(dz)"
                [class.text-irb-accent]="isDeadzone(dz)"
                [class.shadow-sm]="isDeadzone(dz)"
                [class.bg-transparent]="!isDeadzone(dz)"
                [class.text-irb-muted]="!isDeadzone(dz)"
                (click)="setDeadzone(dz)"
              >
                {{ Math.round(dz * 100) }}%
              </button>
            }
          </div>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-irb-border pt-3">
          <div>
            <div class="text-sm font-semibold text-irb-text">Keep screen awake</div>
            <div class="text-xs text-irb-muted">Prevents sleep while driving or mapping.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Keep screen awake"
            [attr.aria-checked]="settings.keepScreenAwake()"
            class="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-0 transition-colors"
            [class.bg-irb-accent]="settings.keepScreenAwake()"
            [class.bg-slate-300]="!settings.keepScreenAwake()"
            (click)="toggleWakeLock()"
          >
            <span
              class="inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform"
              [class.translate-x-7]="settings.keepScreenAwake()"
              [class.translate-x-1]="!settings.keepScreenAwake()"
            ></span>
          </button>
        </div>
      </div>

      <!-- Robot sleep, kept on the M5Stack -->
      <div class="irb-card flex flex-col gap-4">
        <div>
          <h2 class="m-0 text-sm font-bold text-irb-text">Robot sleep</h2>
          <p class="m-0 mt-0.5 text-xs text-irb-muted">
            The M5Stack keeps the robot awake and lets it sleep. These settings are saved on the M5Stack.
          </p>
        </div>

        @if (sleep(); as current) {
          <div class="flex flex-col gap-2">
            <span class="text-sm font-semibold text-irb-text">Stay awake after last use</span>
            <div class="grid grid-cols-5 gap-1 rounded-xl bg-irb-subtle p-1">
              @for (opt of awakeOptions; track opt.value) {
                <button
                  type="button"
                  class="irb-touch min-h-10 cursor-pointer rounded-lg border-0 text-xs font-semibold transition-colors"
                  [attr.aria-pressed]="current.awakeMinutes === opt.value"
                  [class.bg-irb-panel]="current.awakeMinutes === opt.value"
                  [class.text-irb-accent]="current.awakeMinutes === opt.value"
                  [class.shadow-sm]="current.awakeMinutes === opt.value"
                  [class.bg-transparent]="current.awakeMinutes !== opt.value"
                  [class.text-irb-muted]="current.awakeMinutes !== opt.value"
                  (click)="saveSleep({ awakeMinutes: opt.value, minBatteryPercent: current.minBatteryPercent })"
                >
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>

          <div class="flex flex-col gap-2 border-t border-irb-border pt-3">
            <span class="text-sm font-semibold text-irb-text">Let it sleep when the battery is below</span>
            <div class="grid grid-cols-4 gap-1 rounded-xl bg-irb-subtle p-1">
              @for (opt of batteryOptions; track opt.value) {
                <button
                  type="button"
                  class="irb-touch min-h-10 cursor-pointer rounded-lg border-0 text-xs font-semibold transition-colors"
                  [attr.aria-pressed]="current.minBatteryPercent === opt.value"
                  [class.bg-irb-panel]="current.minBatteryPercent === opt.value"
                  [class.text-irb-accent]="current.minBatteryPercent === opt.value"
                  [class.shadow-sm]="current.minBatteryPercent === opt.value"
                  [class.bg-transparent]="current.minBatteryPercent !== opt.value"
                  [class.text-irb-muted]="current.minBatteryPercent !== opt.value"
                  (click)="saveSleep({ awakeMinutes: current.awakeMinutes, minBatteryPercent: opt.value })"
                >
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>
        } @else {
          <p class="m-0 text-xs text-irb-muted">Not available: the M5Stack is offline or needs a firmware update.</p>
        }
      </div>

      <!-- Appearance -->
      <div class="irb-card flex flex-col gap-3">
        <h2 class="m-0 text-sm font-bold text-irb-text">Appearance</h2>
        <div class="grid grid-cols-3 gap-1 rounded-xl bg-irb-subtle p-1">
          @for (opt of themeOptions; track opt.value) {
            <button
              type="button"
              class="irb-touch min-h-10 cursor-pointer rounded-lg border-0 text-xs font-semibold transition-colors"
              [class.bg-irb-panel]="settings.theme() === opt.value"
              [class.text-irb-accent]="settings.theme() === opt.value"
              [class.shadow-sm]="settings.theme() === opt.value"
              [class.bg-transparent]="settings.theme() !== opt.value"
              [class.text-irb-muted]="settings.theme() !== opt.value"
              (click)="setTheme(opt.value)"
            >
              {{ opt.label }}
            </button>
          }
        </div>
      </div>

      <!-- Robots & fleet navigation -->
      <div class="irb-card flex flex-col divide-y divide-irb-border p-0">
        @if (session.activeRobot(); as bot) {
          <a
            [routerLink]="['/robots', bot.id]"
            class="irb-touch flex items-center justify-between px-4 py-3.5 text-sm font-semibold text-irb-text no-underline"
          >
            <span>Configure {{ bot.name }}</span>
            <span class="text-irb-muted">›</span>
          </a>
        }
        <a
          routerLink="/robots"
          class="irb-touch flex items-center justify-between px-4 py-3.5 text-sm font-semibold text-irb-text no-underline"
        >
          <span>Manage all robots</span>
          <span class="text-irb-muted">›</span>
        </a>
        <a
          routerLink="/robots/new"
          class="irb-touch flex items-center justify-between px-4 py-3.5 text-sm font-semibold text-irb-accent no-underline"
        >
          <span>+ Register new robot</span>
          <span class="text-irb-muted">›</span>
        </a>
      </div>

      <button
        type="button"
        class="irb-touch cursor-pointer rounded-2xl border border-irb-border bg-irb-panel text-xs font-semibold text-irb-muted"
        (click)="resetSettings()"
      >
        Reset app settings
      </button>
    </section>
  `,
})
export class SettingsPage {
  private readonly dispatcher = inject(Dispatcher);
  private readonly messages = inject(MessageService);
  protected readonly settings = inject(AppSettingsStore);
  protected readonly session = inject(ActiveRobotSession);
  protected readonly link = inject(RobotLink);

  protected readonly Math = Math;
  protected readonly tokenDraft = signal(this.settings.directPairingToken());
  protected readonly showToken = signal(false);

  protected readonly sensitivityOptions: readonly { label: string; value: TurnSensitivity }[] = [
    { label: 'Low', value: 'low' },
    { label: 'Medium', value: 'medium' },
    { label: 'High', value: 'high' },
  ];

  protected readonly deadzoneOptions: readonly number[] = [0.05, 0.08, 0.12];

  protected readonly themeOptions: readonly { label: string; value: ThemePreference }[] = [
    { label: 'Light', value: 'light' },
    { label: 'Dark', value: 'dark' },
    { label: 'System', value: 'system' },
  ];

  protected readonly awakeOptions: readonly { label: string; value: number }[] = [
    { label: 'Off', value: 0 },
    { label: '15 min', value: 15 },
    { label: '30 min', value: 30 },
    { label: '1 h', value: 60 },
    { label: '2 h', value: 120 },
  ];

  protected readonly batteryOptions: readonly { label: string; value: number }[] = [
    { label: '15%', value: 15 },
    { label: '25%', value: 25 },
    { label: '40%', value: 40 },
    { label: '60%', value: 60 },
  ];

  /** What the M5Stack itself reports, so a button only lights up once the robot has the new value. */
  protected readonly sleep = computed(() =>
    this.link.mode() === 'offline' ? null : (this.link.latestTelemetry()?.sleep ?? null),
  );

  protected readonly activeRobotMaxSpeed = computed(() => this.session.activeRobot()?.maxDriveSpeedMmPerSec ?? 250);

  protected saveToken(): void {
    this.dispatcher.dispatch(settingsPageEvents.pairingTokenSaved(this.tokenDraft()));
    this.messages.add({ severity: 'success', summary: 'Pairing token saved', life: 2200 });
  }

  protected clearToken(): void {
    this.tokenDraft.set('');
    this.dispatcher.dispatch(settingsPageEvents.pairingTokenSaved(''));
    this.messages.add({ severity: 'info', summary: 'Pairing token cleared', life: 2000 });
  }

  protected togglePreferDirect(): void {
    this.dispatcher.dispatch(settingsPageEvents.preferDirectToggled(!this.settings.preferDirectConnection()));
  }

  protected toggleDefaultSpeed(): void {
    const next = this.settings.maxSpeedOverrideMmPerSec() === null ? this.activeRobotMaxSpeed() : null;
    this.dispatcher.dispatch(settingsPageEvents.maxSpeedOverrideChanged(next));
  }

  protected setMaxSpeedOverride(value: number): void {
    this.dispatcher.dispatch(settingsPageEvents.maxSpeedOverrideChanged(value));
  }

  protected setSensitivity(value: TurnSensitivity): void {
    this.dispatcher.dispatch(settingsPageEvents.turnSensitivityChanged(value));
  }

  protected isDeadzone(value: number): boolean {
    return Math.abs(this.settings.joystickDeadzone() - value) < 0.005;
  }

  protected setDeadzone(value: number): void {
    this.dispatcher.dispatch(settingsPageEvents.deadzoneChanged(value));
  }

  protected toggleWakeLock(): void {
    this.dispatcher.dispatch(settingsPageEvents.keepScreenAwakeToggled(!this.settings.keepScreenAwake()));
  }

  protected async saveSleep(next: RobotSleepSettings): Promise<void> {
    try {
      await this.link.sendSleepSettings(next);
    } catch {
      this.messages.add({ severity: 'error', summary: 'The robot did not get the new setting', life: 4000 });
    }
  }

  protected setTheme(value: ThemePreference): void {
    this.dispatcher.dispatch(settingsPageEvents.themeChanged(value));
  }

  protected resetSettings(): void {
    this.tokenDraft.set('');
    this.dispatcher.dispatch(settingsPageEvents.resetRequested());
    this.messages.add({ severity: 'info', summary: 'Settings reset to defaults', life: 2000 });
  }
}
