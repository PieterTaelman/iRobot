import { Page, expect, test } from '@playwright/test';

const robot = {
  id: '0192b100-0000-7000-8000-000000000001',
  name: 'Roomba 965',
  firmwareVersion: '0.1.0',
  lastSeenAt: null,
  activeMapId: 'map-1',
  directHost: 'irobot.local',
  maxDriveSpeedMmPerSec: 250,
  maxRecordSpeedMmPerSec: 150,
  createdAt: '2026-12-20T08:00:00Z',
  createdBy: 'seed',
  modifiedAt: null,
  modifiedBy: null,
  rowVersion: 'AAAAAAAAB9E=',
};

const mapOf = (id: string, name: string) => ({
  id,
  robotId: robot.id,
  name,
  version: 1,
  dockX: 0,
  dockY: 0,
  workAreas: [],
  noGoZones: [],
  channels: [],
  createdAt: '2026-12-20T08:00:00Z',
  createdBy: 'seed',
  modifiedAt: null,
  modifiedBy: null,
  rowVersion: 'AAAAAAAAB9E=',
});

/** Fake server with two maps, and a fake robot on the direct link that collects every command. */
async function fakeBackend(page: Page): Promise<{ commands: string[] }> {
  const commands: string[] = [];
  let maps = [mapOf('map-2', 'Beneden'), mapOf('map-1', 'Ground floor')];
  await page.route('**/api/v1/robots**', (route) =>
    route.fulfill({ json: { items: [robot], totalCount: 1, page: 1, pageSize: 25 } }),
  );
  await page.route('**/api/v1/maps**', (route) => {
    const id = new URL(route.request().url()).pathname.split('/maps/')[1];
    if (route.request().method() === 'DELETE') {
      maps = maps.filter((m) => m.id !== id);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: id ? maps.find((m) => m.id === id) : maps });
  });
  await page.routeWebSocket(/irobot\.local/, (ws) => {
    ws.onMessage((message) => commands.push((JSON.parse(String(message)) as { t: string }).t));
  });
  return { commands };
}

test('recording a zone is landscape on an upright phone, with every control on the screen', async ({ page }) => {
  const { commands } = await fakeBackend(page);
  // iPhone with the address bar in view.
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/map/wizard?mapId=map-1');
  await page.getByRole('button', { name: 'Start Mapping' }).click();

  const speed = page.getByRole('slider', { name: 'Speed' });
  const steer = page.getByRole('slider', { name: 'Steer' });
  await expect.poll(async () => (await steer.boundingBox())!.y - (await speed.boundingBox())!.y).toBeGreaterThan(200);

  const controls = [
    speed,
    steer,
    page.getByRole('status').filter({ hasText: /\S/ }),
    page.getByRole('button', { name: 'Reset start' }),
    page.getByRole('button', { name: 'Cancel recording' }),
    page.getByRole('button', { name: 'Create & Save Zone' }),
  ];
  const boxes = [];
  for (const control of controls) {
    await expect(control).toBeInViewport({ ratio: 1 });
    boxes.push((await control.boundingBox())!);
  }
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart).toBe(true);
    }
  }

  await expect.poll(() => commands).toContain('rec.start');
  await page.getByRole('button', { name: 'Cancel recording' }).click();
  await expect.poll(() => commands).toContain('rec.cancel');
  await expect(page.getByRole('button', { name: 'Save & Dock' })).toBeInViewport({ ratio: 1 });
});

test('deletes every map after a question, also the one the robot cleans with', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/map');

  await page.getByRole('button', { name: 'Beneden (v1)' }).click();
  await page.getByRole('button', { name: 'Delete map Beneden' }).click();
  await page.getByRole('button', { name: 'Delete map', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Beneden (v1)' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete map Ground floor' }).click();
  await expect(page.getByText('It cannot clean until you create a new map.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete map', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ground floor (v1)' })).toHaveCount(0);
});

test('keeps /map upright when the phone lies on its side, and it still scrolls', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/map');
  const heading = page.getByRole('heading', { name: 'Maps' });
  await expect(heading).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  const lieDown = (type: 'landscapePrimary' | 'landscapeSecondary', angle: number) =>
    cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 780,
      height: 390,
      deviceScaleFactor: 1,
      mobile: true,
      screenOrientation: { type, angle },
    });
  const tab = page.getByRole('link', { name: 'Settings' });

  // The top of the phone points left, so the tabs belong on the right of the screen.
  await lieDown('landscapePrimary', 90);
  await expect.poll(async () => (await tab.boundingBox())!.x).toBeGreaterThan(600);
  await expect(heading).toBeInViewport({ ratio: 1 });

  await lieDown('landscapeSecondary', 270);
  await expect.poll(async () => (await tab.boundingBox())!.x).toBeLessThan(100);
  await page.getByRole('button', { name: 'Delete map Ground floor' }).tap();
  const question = page.getByRole('button', { name: 'Delete map', exact: true });
  await question.scrollIntoViewIfNeeded();
  await expect(question).toBeInViewport({ ratio: 1 });
});

test('adds a map through the plus button', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/map');
  await expect(page.getByLabel('New map')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add map' }).tap();
  const name = page.getByLabel('New map');
  await expect(name).toBeFocused();
  // Safari on iPhone zooms the page in on fields with smaller text.
  await expect(name).toHaveCSS('font-size', '16px');
  await name.fill('Upstairs');
  const created = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/maps'));
  await page.getByRole('button', { name: 'Create' }).tap();
  expect((await created).postDataJSON()).toMatchObject({ name: 'Upstairs' });
});
