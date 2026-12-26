import { expect, test } from '@playwright/test';

const robot = {
  id: '0192b100-0000-7000-8000-000000000001',
  name: 'Roomba 965',
  firmwareVersion: '0.14.0',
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

test('starts the Bluetooth scan and shows what the robot detects', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('irb.settings.v1', JSON.stringify({ preferDirectConnection: true })),
  );
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 25 } }),
  );
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ json: { items: [robot], totalCount: 1, page: 1, pageSize: 25 } }),
  );
  await page.routeWebSocket('ws://irobot.local/ws', (ws) => {
    let running = false;
    const report = () =>
      ws.send(
        JSON.stringify({
          t: 'tag',
          running,
          paused: false,
          devices: running
            ? [
                {
                  id: 70001,
                  kind: 'named',
                  name: "Fresh 'n Rebel B.V.",
                  rssi: -64,
                  age: 1200,
                  model: 'accessory',
                  mac: 'D4:12:AB:00:11:22',
                  bat: 1,
                  away: false,
                },
                { id: 70002, kind: 'unknown', name: '', rssi: -88, age: 3000, model: 'airtag' },
              ]
            : [],
        }),
      );
    ws.onMessage((data) => {
      const message = JSON.parse(String(data)) as { t: string; on?: boolean };
      if (message.t === 'tag.scan') running = message.on === true;
      report();
    });
    setInterval(report, 1000);
  });

  await page.goto('/clean');
  await page.getByRole('link', { name: 'Open radar' }).click();
  await expect(page.getByText('Bluetooth is off')).toBeVisible();
  await page.getByRole('button', { name: 'Start scanning' }).click();

  await expect(page.getByRole('img', { name: /^Close\. Fresh 'n Rebel B\.V\./ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Detected' }).getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', { name: "Fresh 'n Rebel B.V. as favourite" }).click();
  await page.getByRole('button', { name: /^AirTag \w{4} as favourite/ }).click();
  await expect(page.getByRole('button', { name: /as favourite/, pressed: true })).toHaveCount(2);
  await expect(page.getByText(/^Tracking/)).toHaveCount(0);

  // The turning beam must not make the page wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole('button', { name: "Details of Fresh 'n Rebel B.V." }).click();
  const details = page.getByRole('dialog', { name: "Details of Fresh 'n Rebel B.V." });
  await expect(details.getByText('D4:12:AB:00:11:22')).toBeVisible();
  await details.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(details).toBeHidden();
  await page.getByRole('button', { name: "Track Fresh 'n Rebel B.V." }).click();
  await expect(page.getByText("Tracking Fresh 'n Rebel B.V.")).toBeVisible();

  await page.getByRole('button', { name: 'Stop scanning' }).click();
  await expect(page.getByText('Bluetooth is off')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Detected' }).getByRole('listitem')).toHaveCount(2);

  await page.reload();
  await expect(page.getByText('Not live.')).toBeVisible();
  await expect(page.getByText("Tracking Fresh 'n Rebel B.V.")).toBeVisible();

  await page.getByRole('button', { name: /^Track AirTag/ }).click();
  await expect(page.getByText(/^Tracking AirTag/)).toBeVisible();
  await page.getByRole('button', { name: 'Stop tracking' }).click();
  await expect(page.getByText(/^Tracking/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Reset list' }).click();
  await expect(page.getByRole('region', { name: 'Detected' })).toBeHidden();
});
