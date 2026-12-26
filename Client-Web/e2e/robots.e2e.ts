import { expect, test } from '@playwright/test';

test('shows the Robots page with mobile navigation', async ({ page }) => {
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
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
      }),
    }),
  );

  await page.goto('/robots');
  await expect(page.getByRole('heading', { name: 'Robots' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Roomba 965/ })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
});
