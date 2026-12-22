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
