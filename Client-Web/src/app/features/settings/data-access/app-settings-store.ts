import { computed, effect } from '@angular/core';
import { signalStore, withComputed, withHooks, withState } from '@ngrx/signals';
import { on, withReducer } from '@ngrx/signals/events';
import { settingsPageEvents } from './settings.events';
import {
  AppSettings,
  DEFAULT_APP_SETTINGS,
  TURN_SENSITIVITY_GAIN,
  ThemePreference,
  TurnSensitivity,
} from './settings.models';

export const SETTINGS_STORAGE_KEY = 'irb.settings.v1';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

function isTurnSensitivity(value: unknown): value is TurnSensitivity {
  return value === 'low' || value === 'medium' || value === 'high';
}

function loadInitialSettings(): AppSettings {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_APP_SETTINGS };
  }
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_APP_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<Record<keyof AppSettings, unknown>>;
    return {
      directPairingToken:
        typeof parsed.directPairingToken === 'string'
          ? parsed.directPairingToken
          : DEFAULT_APP_SETTINGS.directPairingToken,
      preferDirectConnection:
        typeof parsed.preferDirectConnection === 'boolean'
          ? parsed.preferDirectConnection
          : DEFAULT_APP_SETTINGS.preferDirectConnection,
      activeRobotId: typeof parsed.activeRobotId === 'string' ? parsed.activeRobotId : null,
      maxSpeedOverrideMmPerSec:
        typeof parsed.maxSpeedOverrideMmPerSec === 'number' && Number.isFinite(parsed.maxSpeedOverrideMmPerSec)
          ? clamp(Math.round(parsed.maxSpeedOverrideMmPerSec), 80, 300)
          : null,
      turnSensitivity: isTurnSensitivity(parsed.turnSensitivity)
        ? parsed.turnSensitivity
        : DEFAULT_APP_SETTINGS.turnSensitivity,
      joystickDeadzone:
        typeof parsed.joystickDeadzone === 'number' && Number.isFinite(parsed.joystickDeadzone)
          ? clamp(parsed.joystickDeadzone, 0.02, 0.25)
          : DEFAULT_APP_SETTINGS.joystickDeadzone,
      keepScreenAwake:
        typeof parsed.keepScreenAwake === 'boolean' ? parsed.keepScreenAwake : DEFAULT_APP_SETTINGS.keepScreenAwake,
      theme: isThemePreference(parsed.theme) ? parsed.theme : DEFAULT_APP_SETTINGS.theme,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

function resolveSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const AppSettingsStore = signalStore(
  { providedIn: 'root' },
  withState(loadInitialSettings),
  withComputed((store) => ({
    hasPairingToken: computed(() => store.directPairingToken().trim().length > 0),
    turnGain: computed(() => TURN_SENSITIVITY_GAIN[store.turnSensitivity()]),
    isDarkMode: computed(() => {
      const pref = store.theme();
      return pref === 'dark' || (pref === 'system' && resolveSystemPrefersDark());
    }),
  })),
  withReducer(
    on(settingsPageEvents.pairingTokenSaved, ({ payload }) => ({
      directPairingToken: payload.trim(),
    })),
    on(settingsPageEvents.preferDirectToggled, ({ payload }) => ({
      preferDirectConnection: payload,
    })),
    on(settingsPageEvents.activeRobotSelected, ({ payload }) => ({
      activeRobotId: payload,
    })),
    on(settingsPageEvents.maxSpeedOverrideChanged, ({ payload }) => ({
      maxSpeedOverrideMmPerSec: payload === null ? null : clamp(Math.round(payload), 80, 300),
    })),
    on(settingsPageEvents.turnSensitivityChanged, ({ payload }) => ({
      turnSensitivity: payload,
    })),
    on(settingsPageEvents.deadzoneChanged, ({ payload }) => ({
      joystickDeadzone: clamp(payload, 0.02, 0.25),
    })),
    on(settingsPageEvents.keepScreenAwakeToggled, ({ payload }) => ({
      keepScreenAwake: payload,
    })),
    on(settingsPageEvents.themeChanged, ({ payload }) => ({
      theme: payload,
    })),
    on(settingsPageEvents.resetRequested, () => ({ ...DEFAULT_APP_SETTINGS })),
  ),
  withHooks({
    onInit(store) {
      effect(() => {
        const snapshot: AppSettings = {
          directPairingToken: store.directPairingToken(),
          preferDirectConnection: store.preferDirectConnection(),
          activeRobotId: store.activeRobotId(),
          maxSpeedOverrideMmPerSec: store.maxSpeedOverrideMmPerSec(),
          turnSensitivity: store.turnSensitivity(),
          joystickDeadzone: store.joystickDeadzone(),
          keepScreenAwake: store.keepScreenAwake(),
          theme: store.theme(),
        };
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(snapshot));
          } catch {
            // Ignore storage quota errors in restricted browsing modes.
          }
        }
        if (typeof document !== 'undefined') {
          document.documentElement.classList.toggle('app-dark', store.isDarkMode());
        }
      });
    },
  }),
);
