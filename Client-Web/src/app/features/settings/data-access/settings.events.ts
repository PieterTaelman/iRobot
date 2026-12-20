import { type } from '@ngrx/signals';
import { eventGroup } from '@ngrx/signals/events';
import { ThemePreference, TurnSensitivity } from './settings.models';

export const settingsPageEvents = eventGroup({
  source: 'Settings Page',
  events: {
    pairingTokenSaved: type<string>(),
    preferDirectToggled: type<boolean>(),
    activeRobotSelected: type<string>(),
    maxSpeedOverrideChanged: type<number | null>(),
    turnSensitivityChanged: type<TurnSensitivity>(),
    deadzoneChanged: type<number>(),
    keepScreenAwakeToggled: type<boolean>(),
    themeChanged: type<ThemePreference>(),
    resetRequested: type<void>(),
  },
});
