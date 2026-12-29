import { encode } from 'next-auth/jwt';
import assert from 'node:assert/strict';

import { chromium } from '../../e2e/node_modules/@playwright/test/index.mjs';

const base = 'http://localhost:8794';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error(err.message.slice(0, 180)));
  for (const name of [
    'authjs.session-token',
    '__Secure-authjs.session-token',
  ]) {
    const value = await encode({
      secret: 'isolated-test-only-zeitpal-fixture-secret',
      salt: name,
      token: {
        id: 'tester',
        sub: 'tester',
        email: 'test@example.invalid',
        name: 'Test member',
      },
    });
    await page.context().addCookies([
      {
        name,
        value,
        domain: 'localhost',
        path: '/',
        secure: name.startsWith('__'),
      },
    ]);
  }
  for (const path of ['/', '/de', '/es', '/home/activity']) {
    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    const target = path === '/home/activity' ? 'details summary' : '#activity';
    await page.locator(target).first().waitFor({ timeout: 7000 });
    if (path !== '/home/activity')
      await page.locator('a[href="#downloads"]').first().click();
    for (const extension of ['.zip', '.exe']) {
      await page
        .locator('a[href*="desktop-v0.4.0/"][href$="' + extension + '"]')
        .waitFor();
    }
    for (const width of [375, 1366]) {
      await page.setViewportSize({ width, height: 850 });
      const element = page.locator(target).first();
      const text = await element.innerText();
      const overflow = await element.evaluate(
        (el) => el.scrollWidth - el.clientWidth,
      );
      console.log(path, width, overflow, text.slice(0, 45));
      assert(!/desktop\.[a-z]/i.test(text) && overflow <= 1);
    }
  }
} finally {
  await browser.close();
}
