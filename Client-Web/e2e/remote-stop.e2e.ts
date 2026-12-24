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

test('STOP works with a second finger while a stick is held, and the held stick cannot restart the robot', async ({
  page,
}) => {
  const commands = await openRemote(page);
  const speed = await centerOf(page.getByRole('slider', { name: 'Speed' }));
  const stop = await centerOf(page.getByRole('button', { name: 'STOP' }));
  const cdp = await page.context().newCDPSession(page);

  // Upright phone: the page is turned, so forward is to the right of the screen.
  const thumb = { x: speed.x + 60, y: speed.y, id: 1 };
  await touch(cdp, 'touchStart', [{ ...speed, id: 1 }]);
  await touch(cdp, 'touchMove', [thumb]);
  await expect.poll(() => commands.filter(isDriving).length).toBeGreaterThan(2);

  await touch(cdp, 'touchStart', [thumb, { ...stop, id: 2 }]);
  await expect.poll(() => commands.some((c) => c.t === 'stop'), { timeout: 2000 }).toBe(true);

  // The finger on STOP lets go; the thumb is still on the stick and moves a little.
  for (let i = 0; i < 10; i++) {
    await touch(cdp, 'touchMove', [{ ...thumb, x: thumb.x - i }]);
    await page.waitForTimeout(50);
  }
  const afterStop = commands.slice(commands.findIndex((c) => c.t === 'stop'));
  expect(afterStop.filter(isDriving)).toEqual([]);

  // A new touch on the stick drives again.
  await touch(cdp, 'touchEnd', []);
  await touch(cdp, 'touchStart', [{ ...speed, id: 3 }]);
  await touch(cdp, 'touchMove', [{ ...thumb, id: 3 }]);
  await expect.poll(() => commands.slice(commands.findIndex((c) => c.t === 'stop')).some(isDriving)).toBe(true);
  await touch(cdp, 'touchEnd', []);
});

test('STOP works with one finger and with the keyboard', async ({ page }) => {
  const commands = await openRemote(page);
  const stop = page.getByRole('button', { name: 'STOP' });
  await stop.tap();
  await expect.poll(() => commands.filter((c) => c.t === 'stop').length).toBe(1);
  await stop.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => commands.filter((c) => c.t === 'stop').length).toBe(2);
});
