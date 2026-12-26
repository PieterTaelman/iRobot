import { createHash, createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const robotId = '0192b100-0000-7000-8000-000000000001';

const robot = {
  id: robotId,
  name: 'Roomba 965',
  firmwareVersion: '0.8.0',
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
};

test('signs a firmware file in the browser and follows the update', async ({ page }) => {
  const password = '0123456789abcdef';
  const image = Buffer.concat([Buffer.alloc(1_000_000, 7), Buffer.from(password), Buffer.alloc(1000, 9)]);
  let installed = false;

  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ json: { items: [robot], totalCount: 1, page: 1, pageSize: 25 } }),
  );
  await page.route(`**/api/v1/robots/${robotId}`, (route) => route.fulfill({ json: robot }));
  await page.route(`**/api/v1/robots/${robotId}/firmware`, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({ json: { nonce: 'abc', partition: installed ? 'app1' : 'app0', confirmed: true } });
      return;
    }

    const sha256 = createHash('sha256').update(image).digest('hex');
    expect(request.headers()['x-sha256']).toBe(sha256);
    expect(request.headers()['x-auth']).toBe(createHmac('sha256', password).update(`abc${sha256}`).digest('hex'));
    installed = true;
    await route.fulfill({ status: 204 });
  });

  await page.route(`**/api/v1/robots/${robotId}/firmware/release`, (route) =>
    route.fulfill({ json: { version: null, installedVersion: '0.8.0', updateAvailable: false } }),
  );

  await page.goto(`/robots/${robotId}`);
  await page.getByLabel('Firmware file').setInputFiles({
    name: 'firmware.bin',
    mimeType: 'application/octet-stream',
    buffer: image,
  });
  await page.getByLabel('Update password').fill(password);
  await page.getByRole('button', { name: 'Install update' }).click();

  await expect(page.getByText('The M5Stack restarts.')).toBeVisible();
  await expect(page.getByText('The new version is installed and works.')).toBeVisible({ timeout: 15_000 });
});

test('announces a new version and installs it with one tap', async ({ page }) => {
  let installed = false;

  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 25 } }),
  );
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ json: { items: [robot], totalCount: 1, page: 1, pageSize: 25 } }),
  );
  await page.route(`**/api/v1/robots/${robotId}/firmware`, (route) =>
    route.fulfill({ json: { nonce: 'abc', partition: installed ? 'app1' : 'app0', confirmed: true } }),
  );
  await page.route(`**/api/v1/robots/${robotId}/firmware/release`, async (route) => {
    if (route.request().method() === 'POST') {
      installed = true;
      await route.fulfill({ status: 204 });
      return;
    }
    await route.fulfill({
      json: { version: '0.10.0', installedVersion: installed ? '0.10.0' : '0.8.0', updateAvailable: !installed },
    });
  });

  await page.goto('/clean');
  const notice = page.getByRole('region', { name: 'Robot update' });
  await expect(notice).toContainText('Update 0.10.0');
  await notice.getByRole('button', { name: 'Install' }).click();

  await expect(notice).toContainText('The M5Stack restarts.');
  await expect(notice).toContainText('The new version is installed and works.', { timeout: 15_000 });
});

test('keeps a postponed update under Settings', async ({ page }) => {
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 25 } }),
  );
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ json: { items: [robot], totalCount: 1, page: 1, pageSize: 25 } }),
  );
  await page.route(`**/api/v1/robots/${robotId}/firmware/release`, (route) =>
    route.fulfill({ json: { version: '0.10.0', installedVersion: '0.8.0', updateAvailable: true } }),
  );

  await page.goto('/clean');
  const notice = page.getByRole('region', { name: 'Robot update' });
  await notice.getByRole('button', { name: 'Later' }).click();
  await expect(notice).toBeHidden();

  await page.getByRole('link', { name: /Settings.*robot update ready/ }).click();
  const card = page.getByRole('region', { name: 'Robot software' });
  await expect(card).toContainText('Update 0.10.0');
  await expect(card.getByRole('button', { name: 'Install' })).toBeEnabled();

  // The maps page stays free of updates, because someone may be recording a zone.
  await page.getByRole('link', { name: 'Maps' }).click();
  await expect(page.getByRole('heading', { name: 'Maps' })).toBeVisible();
  await expect(notice).toBeHidden();

  // Installing from Settings continues on Home. Without an answer from the robot the update keeps waiting there.
  await page.route(`**/api/v1/robots/${robotId}/firmware`, () => undefined);
  await page
    .getByRole('link', { name: /Settings/ })
    .last()
    .click();
  await card.getByRole('button', { name: 'Install' }).click();
  await expect(page).toHaveURL(/\/clean$/);
  await expect(notice).toContainText('Updating to 0.10.0');
});
