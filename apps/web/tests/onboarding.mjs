import { encode } from 'next-auth/jwt';
import assert from 'node:assert/strict';

import { chromium } from '../../e2e/node_modules/@playwright/test/index.mjs';

const base = 'http://localhost:8794';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const mode of ['activity', 'leave', 'both']) {
    const id = crypto.randomUUID();
    const page = await browser.newPage({
      timezoneId: 'Europe/Istanbul',
      viewport: { width: 390, height: 844 },
    });
    page.on('pageerror', (err) => console.error(err.message.slice(0, 180)));
    for (const name of [
      'authjs.session-token',
      '__Secure-authjs.session-token',
    ]) {
      const value = await encode({
        secret: 'isolated-test-only-zeitpal-fixture-secret',
        salt: name,
        token: {
          id: id,
          sub: id,
          email: id + '@example.invalid',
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
    page.setDefaultTimeout(10000);
    page.on('response', async (res) => {
      if (res.status() >= 400 && res.url().includes('/api/'))
        console.log(
          'API',
          res.status(),
          res.url(),
          (await res.text()).slice(0, 150),
        );
    });
    try {
      await page.goto(
        base + (mode === 'activity' ? '/home/activity' : '/home'),
      );
      const click = (name) =>
        page.getByRole('button', { name }).first().click();
      await page.getByRole('heading', { name: 'Join your team' }).waitFor();
      await page.waitForLoadState('networkidle');
      await click('Create a new workspace');
      await page
        .getByRole('heading', { name: 'What would you like to track?' })
        .waitFor();
      assert(await page.getByRole('button', { name: 'Continue' }).isDisabled());
      if (mode !== 'leave') await click(/Work time tracking/);
      if (mode !== 'activity') await click(/Holiday tracking/);
      await click('Continue');
      await page.getByLabel('Company or team name').fill('Studio ' + mode);
      await click('Back');
      await click('Continue');
      assert.equal(
        await page.getByLabel('Company or team name').inputValue(),
        'Studio ' + mode,
      );
      assert.equal(
        await page.getByLabel('Workspace time zone').inputValue(),
        'Europe/Istanbul',
      );
      if (mode !== 'activity') {
        await page.getByLabel('Holiday calendar').selectOption('GB');
        await page.getByLabel('State or region').selectOption('ENG');
      } else
        assert.equal(await page.getByLabel('Annual leave days').count(), 0);
      assert.equal(
        await page.getByText('Who gets a daily email?').count(),
        mode === 'leave' ? 0 : 1,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await click('Create workspace');
      await page.waitForURL(
        mode === 'leave' ? '**/home?welcome=1' : '**/home/activity?welcome=1',
      );
      if (mode === 'leave')
        await page.getByText('Your leave calendar is ready').waitFor();
      if (mode !== 'leave') {
        await page
          .getByRole('heading', { name: 'Set up team tracking' })
          .waitFor();
        assert.equal(
          await page
            .locator('a[href*="/releases/download/"][href$=".exe"]')
            .count(),
          1,
        );
        await page.getByText(/Daily email reports ·/).click();
        await page
          .getByLabel('Subject', { exact: true })
          .fill('Studio daily summary');
        await page
          .getByLabel('Focus apps, separated by commas')
          .fill('AutoCAD, Revit');
        await page.getByLabel(/Target percentage/).fill('70');
        await click('Save report settings');
        await page.getByText('Email preferences saved.').waitFor();
        await page.reload();
        await page.getByText(/Daily email reports ·/).click();
        assert.equal(
          await page.getByLabel('Subject', { exact: true }).inputValue(),
          'Studio daily summary',
        );
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
      await page.goto(base + '/home');
      await page.waitForURL(
        mode === 'activity' ? '**/home/activity?org=*' : '**/home',
      );
      console.log('PASS', mode, page.url());
    } catch (e) {
      console.error((await page.locator('body').innerText()).slice(-850));
      throw e;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
