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
