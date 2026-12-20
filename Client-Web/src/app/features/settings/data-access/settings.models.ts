export type ThemePreference = 'light' | 'dark' | 'system';

export type TurnSensitivity = 'low' | 'medium' | 'high';

export interface AppSettings {
  directPairingToken: string;
  preferDirectConnection: boolean;
  activeRobotId: string | null;
  maxSpeedOverrideMmPerSec: number | null;
  turnSensitivity: TurnSensitivity;
  joystickDeadzone: number;
  keepScreenAwake: boolean;
  theme: ThemePreference;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  directPairingToken: '',
  preferDirectConnection: true,
  activeRobotId: null,
  maxSpeedOverrideMmPerSec: null,
  turnSensitivity: 'medium',
  joystickDeadzone: 0.08,
  keepScreenAwake: true,
  theme: 'light',
};

export const TURN_SENSITIVITY_GAIN: Record<TurnSensitivity, number> = {
  low: 0.5,
  medium: 0.7,
  high: 0.9,
};
