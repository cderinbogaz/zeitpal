import assert from 'node:assert/strict';

import { chromium } from '../../e2e/node_modules/@playwright/test/index.mjs';

// Use synthetic local credentials from preview.mjs only.
export async function liveSession({ cookie, post, access, id, started }) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const home = await browser.newPage({
      viewport: { width: 390, height: 860 },
    });
    const activity = await browser.newPage();
    for (const page of [home, activity]) {
      page.setDefaultTimeout(23000);
      await page.context().addCookies(
        cookie.split('; ').map((item) => {
          const [name, value] = item.split('=');
          return {
            name,
            value,
            domain: 'localhost',
            path: '/',
            secure: name.startsWith('__'),
          };
        }),
      );
    }
    const session = (page) =>
      page.getByRole('region', { name: 'Your latest desktop session' });
    const check = async (label) =>
      Promise.all(
        [home, activity].map((page) =>
          session(page).getByText(label, { exact: true }).first().waitFor(),
        ),
      );
    let seq = 0,
      start = started;
    async function upload(state, part) {
      await post(
        'desktop/events',
        { id, seq: ++seq, start, parts: [part], state },
        access,
      );
      start += part.ms;
    }
    await Promise.all([
      home.goto('http://localhost:8794/home'),
      activity.goto('http://localhost:8794/home/activity'),
    ]);
    await check('Recording');
    await upload('paused', { kind: 'app', app: 'AutoCAD', ms: 2000 });
    await check('Paused');
    await check('AutoCAD');
    const daily = activity
      .locator('details')
      .filter({ hasText: 'Test member' })
      .filter({ hasText: 'tracked' })
      .first();
    await daily.locator('summary').click();
    await upload('running', { kind: 'paused', ms: 3000 });
    await check('Recording');
    await check('Paused 00:00:03');
    const unique = 'Revit ' + Date.now();
    await upload('stopped', { kind: 'app', app: unique, ms: 4000 });
    await check('Stopped');
    await check(unique);
    await daily.getByText(unique, { exact: true }).waitFor();
    assert(await daily.evaluate((el) => el.open));
    assert(
      await session(home).evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert(
      !(await home.locator('body').innerText()).includes('leave:dashboard.'),
    );
    await home.screenshot({ path: '/tmp/zp-session-phone.png' });
    await activity.screenshot({ path: '/tmp/zp-session-wide.png' });
    console.log(
      'PASS live dashboard and expanded team report without reloading',
    );
  } finally {
    await browser.close();
  }
}
