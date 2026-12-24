import { expect, test } from '@playwright/test';

const mockRobotsPage = {
  items: [
    {
      id: '0192b100-0000-7000-8000-000000000001',
      name: 'Roomba 965',
      firmwareVersion: '0.1.0',
      lastSeenAt: null,
      activeMapId: null,
      directHost: 'irobot.local',
      maxDriveSpeedMmPerSec: 250,
      maxRecordSpeedMmPerSec: 150,
      createdAt: '2026-12-20T08:00:00Z',
      createdBy: 'seed',
      modifiedAt: null,
      modifiedBy: null,
      rowVersion: 'AAAAAAAAB9E=',
    },
  ],
  totalCount: 1,
  page: 1,
  pageSize: 25,
};

test('saves the Direct pairing token in Settings and persists across reload', async ({ page }) => {
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRobotsPage) }),
  );

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  const tokenInput = page.getByLabel('Direct pairing token');
  await tokenInput.fill('pair-token-demo');
  await page.getByRole('button', { name: 'Save token' }).click();

  await page.reload();
  await expect(page.getByLabel('Direct pairing token')).toHaveValue('pair-token-demo');
});

test('shows dual single-axis joysticks on /remote without a pairing token input', async ({ page }) => {
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRobotsPage) }),
  );
  await page.route('**/api/v1/maps**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) }),
  );

  await page.goto('/remote');
  await expect(page.getByRole('slider', { name: 'Speed' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Steer' })).toBeVisible();
  await expect(page.getByLabel('Direct pairing token')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'STOP' })).toBeVisible();
});

test('turns /remote to landscape on an upright phone and keeps the sticks correct', async ({ page }) => {
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRobotsPage) }),
  );
  await page.route('**/api/v1/maps**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) }),
  );

  await page.goto('/remote');
  const speed = page.getByRole('slider', { name: 'Speed' });
  const steer = page.getByRole('slider', { name: 'Steer' });
  const centerOf = async (stick: typeof speed) => {
    const box = (await stick.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await expect.poll(async () => (await centerOf(steer)).y - (await centerOf(speed)).y).toBeGreaterThan(200);

  // The top of the turned page is on the right of the screen, so pushing right means driving forward.
  const speedCenter = await centerOf(speed);
  await page.mouse.move(speedCenter.x, speedCenter.y);
  await page.mouse.down();
  await page.mouse.move(speedCenter.x + 70, speedCenter.y);
  await expect(speed).toHaveAttribute('aria-valuenow', '100');

  // Turning the phone while driving must let go of the stick.
  await page.setViewportSize({ width: 839, height: 412 });
  await expect(speed).toHaveAttribute('aria-valuenow', '0');
  await page.mouse.up();

  // With the phone really in landscape the page is not turned, so up means forward again.
  await expect.poll(async () => (await centerOf(steer)).x - (await centerOf(speed)).x).toBeGreaterThan(200);
  const landscapeCenter = await centerOf(speed);
  await page.mouse.move(landscapeCenter.x, landscapeCenter.y);
  await page.mouse.down();
  await page.mouse.move(landscapeCenter.x, landscapeCenter.y - 70);
  await expect(speed).toHaveAttribute('aria-valuenow', '100');
  await page.mouse.up();

  await page.setViewportSize({ width: 412, height: 839 });
  await expect.poll(async () => (await centerOf(steer)).y - (await centerOf(speed)).y).toBeGreaterThan(200);
  const steerCenter = await centerOf(steer);
  await page.mouse.move(steerCenter.x, steerCenter.y);
  await page.mouse.down();
  await page.mouse.move(steerCenter.x, steerCenter.y + 70);
  await expect(steer).toHaveAttribute('aria-valuenow', '100');
  await page.mouse.up();
});
