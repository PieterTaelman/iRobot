import { TestBed } from '@angular/core/testing';
import { Dispatcher } from '@ngrx/signals/events';
import { AppSettingsStore, SETTINGS_STORAGE_KEY } from './app-settings-store';
import { settingsPageEvents } from './settings.events';

describe('AppSettingsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('app-dark');
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('app-dark');
  });

  it('loads default values when storage is empty', () => {
    const store = TestBed.inject(AppSettingsStore);
    expect(store.directPairingToken()).toBe('');
    expect(store.preferDirectConnection()).toBe(true);
    expect(store.activeRobotId()).toBeNull();
    expect(store.turnSensitivity()).toBe('medium');
    expect(store.turnGain()).toBe(0.7);
    expect(store.joystickDeadzone()).toBe(0.08);
    expect(store.theme()).toBe('light');
  });

  it('persists direct pairing token and active robot to localStorage', () => {
    const store = TestBed.inject(AppSettingsStore);
    const dispatcher = TestBed.inject(Dispatcher);

    dispatcher.dispatch(settingsPageEvents.pairingTokenSaved('  secret-token-123  '));
    dispatcher.dispatch(settingsPageEvents.activeRobotSelected('bot-42'));
    TestBed.tick();

    expect(store.directPairingToken()).toBe('secret-token-123');
    expect(store.hasPairingToken()).toBe(true);
    expect(store.activeRobotId()).toBe('bot-42');

    const stored = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}');
    expect(stored.directPairingToken).toBe('secret-token-123');
    expect(stored.activeRobotId).toBe('bot-42');
  });

  it('hydrates previously stored settings on startup', () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        directPairingToken: 'persisted-key',
        preferDirectConnection: false,
        turnSensitivity: 'high',
        theme: 'dark',
      }),
    );

    const store = TestBed.inject(AppSettingsStore);
    TestBed.tick();

    expect(store.directPairingToken()).toBe('persisted-key');
    expect(store.preferDirectConnection()).toBe(false);
    expect(store.turnSensitivity()).toBe('high');
    expect(store.turnGain()).toBe(0.9);
    expect(store.isDarkMode()).toBe(true);
    expect(document.documentElement.classList.contains('app-dark')).toBe(true);
  });

  it('toggles app-dark class and resets to defaults', () => {
    const store = TestBed.inject(AppSettingsStore);
    const dispatcher = TestBed.inject(Dispatcher);

    dispatcher.dispatch(settingsPageEvents.themeChanged('dark'));
    dispatcher.dispatch(settingsPageEvents.pairingTokenSaved('temp-token'));
    TestBed.tick();
    expect(document.documentElement.classList.contains('app-dark')).toBe(true);

    dispatcher.dispatch(settingsPageEvents.resetRequested());
    TestBed.tick();
    expect(store.directPairingToken()).toBe('');
    expect(store.theme()).toBe('light');
    expect(document.documentElement.classList.contains('app-dark')).toBe(false);
  });
});
