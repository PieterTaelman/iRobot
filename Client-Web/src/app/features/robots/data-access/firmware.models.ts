export interface RobotFirmware {
  /** One-time number to sign. Works for 60 seconds. */
  nonce: string;
  /** Changes when a new version starts. */
  partition: string;
  /** False while a new version is still on trial. */
  confirmed: boolean;
}

export interface FirmwareSignature {
  sha256: string;
  auth: string;
}

export type FirmwareStep = 'idle' | 'sending' | 'restarting' | 'trial' | 'done' | 'failed';

export interface FirmwareProgress {
  step: FirmwareStep;
  /** Why it failed. */
  error?: string;
}

export interface FirmwareUpdateRequest {
  robotId: string;
  file: Blob;
  password: string;
}
