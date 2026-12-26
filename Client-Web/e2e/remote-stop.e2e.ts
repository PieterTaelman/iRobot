import { CDPSession, Locator, Page, expect, test } from '@playwright/test';

const robots = {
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

interface Command {
  t: string;
  l?: number;
  r?: number;
}

/** Opens the remote with a fake robot on the direct link and collects every command it receives. */
async function openRemote(page: Page): Promise<Command[]> {
  const commands: Command[] = [];
  await page.route('**/api/v1/robots**', (route) => route.fulfill({ json: robots }));
  await page.route('**/api/v1/maps**', (route) => route.fulfill({ json: [] }));
  await page.routeWebSocket(/irobot\.local/, (ws) => {
    ws.onMessage((message) => commands.push(JSON.parse(String(message)) as Command));
  });
  await page.goto('/remote');
  await expect(page.getByText('Direct', { exact: true })).toBeVisible();
  return commands;
}

async function centerOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = (await target.boundingBox())!;
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

const isDriving = (command: Command) => command.t === 'drive' && (command.l !== 0 || command.r !== 0);

async function touch(cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: object[]): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points as never });
}

/** Pushes the speed stick forward. Upright phone: the page is turned, so forward is to the right of the screen. */
async function pushForward(page: Page, cdp: CDPSession): Promise<void> {
  const speed = await centerOf(page.getByRole('slider', { name: 'Speed' }));
  await touch(cdp, 'touchStart', [{ ...speed, id: 1 }]);
  await touch(cdp, 'touchMove', [{ x: speed.x + 60, y: speed.y, id: 1 }]);
}

test('there is no STOP button, and letting go of the stick stops the robot', async ({ page }) => {
  const commands = await openRemote(page);
  await expect(page.getByRole('button', { name: 'STOP' })).toHaveCount(0);
  const cdp = await page.context().newCDPSession(page);

  await pushForward(page, cdp);
  await expect.poll(() => commands.filter(isDriving).length).toBeGreaterThan(2);
  await touch(cdp, 'touchEnd', []);
  await expect.poll(() => commands.at(-1)).toMatchObject({ t: 'drive', l: 0, r: 0 });
});

test('leaving the page stops the drive commands, also with a held stick', async ({ page }) => {
  const commands = await openRemote(page);
  const cdp = await page.context().newCDPSession(page);
  await pushForward(page, cdp);
  await expect.poll(() => commands.filter(isDriving).length).toBeGreaterThan(2);

  await page.getByRole('button', { name: 'Close remote' }).dispatchEvent('click');
  await expect(page).toHaveURL(/clean/);
  const sent = commands.filter(isDriving).length;
  await page.waitForTimeout(400);
  expect(commands.filter(isDriving).length).toBe(sent);
});

test('touching a stick stops a robot that drives to the dock, and Space stops it on a keyboard', async ({ page }) => {
  const commands = await openRemote(page);
  const cdp = await page.context().newCDPSession(page);
  await page.getByRole('button', { name: 'Send robot to dock' }).tap();
  await expect.poll(() => commands.some((c) => c.t === 'dock')).toBe(true);

  const speed = await centerOf(page.getByRole('slider', { name: 'Speed' }));
  await touch(cdp, 'touchStart', [{ ...speed, id: 1 }]);
  await expect.poll(() => commands.filter((c) => c.t === 'stop').length).toBe(1);
  await touch(cdp, 'touchEnd', []);

  await page.keyboard.press('Space');
  await expect.poll(() => commands.filter((c) => c.t === 'stop').length).toBe(2);
});
