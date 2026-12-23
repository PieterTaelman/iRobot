import { FirmwareSignature } from './firmware.models';

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The signature the M5Stack checks: HMAC-SHA256(password, nonce + hash of the file). */
export async function signFirmware(
  image: Uint8Array<ArrayBuffer>,
  password: string,
  nonce: string,
): Promise<FirmwareSignature> {
  const sha256 = toHex(await crypto.subtle.digest('SHA-256', image));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return { sha256, auth: toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(nonce + sha256))) };
}

/**
 * True when the firmware was built with this update password. Otherwise the M5Stack would expect another password after
 * the update, and could only be updated with the cable again.
 */
export function containsPassword(image: Uint8Array, password: string): boolean {
  const wanted = encoder.encode(password);
  if (wanted.length === 0) {
    return false;
  }
  for (let start = image.indexOf(wanted[0]); start !== -1; start = image.indexOf(wanted[0], start + 1)) {
    if (wanted.every((byte, i) => image[start + i] === byte)) {
      return true;
    }
  }
  return false;
}
