import { containsPassword, signFirmware } from './firmware-signature';

describe('firmware signature', () => {
  it('signs the same way as Firmware/tools/wifi_upload.py', async () => {
    const image = new TextEncoder().encode('firmware');

    // Values made with Python: hmac.new(b"secret", (nonce + sha256).encode(), hashlib.sha256).hexdigest()
    expect(await signFirmware(image, 'secret', 'nonce')).toEqual({
      sha256: 'c3bf47ea1f4a4a605470313cacb3a44f4a461f68c6faeab07e737610cb5ac835',
      auth: '237ecbd87a7e2347013dce844e4b41de4660a70c3d4f94a11402f9e96e3d1540',
    });
  });

  it('finds the password that the firmware was built with', () => {
    const image = new TextEncoder().encode('xx sesecret yy');

    expect(containsPassword(image, 'secret')).toBe(true);
    expect(containsPassword(image, 'secrets')).toBe(false);
    expect(containsPassword(image, '')).toBe(false);
  });
});
