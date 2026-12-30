// Local Worker only, after fixture.sql and join-fixture.sql. Use synthetic
// sessions at the OAuth boundary so no email or external login is required.
import { encode } from 'next-auth/jwt';
import assert from 'node:assert/strict';

import { chromium } from '../../e2e/node_modules/@playwright/test/index.mjs';

const base = 'http://localhost:8794';
const browser = await chromium.launch({ channel: 'chrome' });
async function session(page, id) {
  for (const name of [
    'authjs.session-token',
    '__Secure-authjs.session-token',
  ]) {
    const email = (id === 'tester' ? 'test' : id) + '@example.invalid';
    const value = await encode({
      secret: 'isolated-test-only-zeitpal-fixture-secret',
      salt: name,
      token: { id, sub: id, email, name: id },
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
}
async function account(id) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 850 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page.setDefaultTimeout(14000);
  await page.route('https://www.googletagmanager.com/**', (route) =>
    route.abort(),
  );
  page.on('pageerror', (e) => console.log('JS error', e.message.slice(0, 140)));
  if (id) await session(page, id);
  return page;
}
async function check(page, name) {
  const text = await page.locator('body').innerText();
  assert(!text.includes('Application error'));
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({
    path: '/tmp/zp-join-' + name + '.png',
    fullPage: true,
  });
}
try {
  const admin = await account('tester');
  await admin.goto(base + '/home/admin/members');
  const card = admin.getByRole('region', { name: 'Organization invite link' });
  const input = card.getByLabel('Shareable invite address');
  await card
    .getByText(/Create invite link|Copy link|Resume invite link/)
    .first()
    .waitFor();
  for (const label of ['Resume invite link', 'Create invite link'])
    if (await card.getByText(label).count())
      await card.getByText(label).click();
  await input.waitFor();
  const url = await input.inputValue();
  assert(url.startsWith(base + '/join/'));
  await card.getByText('Copy link').click();
  await card.getByText(/Copied\./).waitFor();
  assert.equal(await admin.evaluate(() => navigator.clipboard.readText()), url);
  await card.screenshot({ path: '/tmp/zp-join-admin.png' });
  await admin.reload();
  assert.equal(await input.inputValue(), url);
  await card.getByText('Pause new joins').click();
  await card.getByText('Resume invite link').waitFor();
  const guest = await account();
  await guest.goto(url);
  await guest.getByText(/New joins are paused/).waitFor();
  await card.getByText('Resume invite link').click();
  assert.equal(await input.inputValue(), url);
  await admin.goto(base + '/home/activity');
  assert.equal(await input.inputValue(), url);
  console.log(
    'PASS admin link creation, clipboard, refresh, pause and resume, same URL in App activity',
  );
  const wrong = await account('assigned');
  const personalUrl = base + '/invite/personal-invite';
  await wrong.route('**/api/auth/provider-availability', (route) =>
    route.fulfill({ json: { emailAvailable: true } }),
  );
  await wrong.goto(personalUrl);
  await wrong.getByText(/invitation is for another email/).waitFor();
  await wrong.waitForLoadState('networkidle');
  await wrong.getByText('Use a different account').click();
  await wrong.getByRole('button', { name: /Google/ }).waitFor();
  assert.equal(wrong.url(), personalUrl);
  let emailCallback;
  await wrong.route('**/api/auth/signin/mailgun*', (route) => {
    emailCallback = new URLSearchParams(route.request().postData()).get(
      'callbackUrl',
    );
    return route.fulfill({ json: { url: base + '/auth/verify' } });
  });
  await wrong.locator('input[type=email]').fill('personal@example.invalid');
  await wrong.locator('button[type=submit]').click();
  await wrong.getByText(/Open the email sent to/).waitFor();
  assert.equal(emailCallback, '/invite/personal-invite');
  console.log('PASS wrong account, sign out, email sign-in callback retained');
  const response = await guest.goto(url);
  assert.equal(response.headers()['referrer-policy'], 'no-referrer');
  assert(!(await guest.content()).includes('GTM-M8HR9P7Z'));
  await guest.getByText('Join Studio test').waitFor();
  await guest.waitForLoadState('networkidle');
  await check(guest, 'signin');
  let callback;
  await guest.route('**/api/auth/signin/google*', async (route) => {
    callback = new URLSearchParams(route.request().postData()).get(
      'callbackUrl',
    );
    await session(guest, 'fresh');
    // Reproduce an authentication handoff that drops the invitation.
    await route.fulfill({ status: 200, json: { url: base + '/home' } });
  });
  await guest.getByRole('button', { name: /Google/ }).click();
  await guest.getByText('fresh@example.invalid').waitFor();
  assert.equal(callback, new URL(url).pathname);
  assert.equal(guest.url(), url);
  for (const route of ['/onboarding/welcome', '/onboarding/create']) {
    await guest.goto(base + route);
    await guest.getByText('Join organization', { exact: true }).waitFor();
    assert.equal(guest.url(), url);
  }
  const ownerRequest = {
    intent: 'create',
    organizationName: 'Accidental owner',
    organizationSlug: 'accidental-owner',
    country: 'GB',
  };
  const blocked = await guest.request.post(base + '/api/onboarding/complete', {
    data: ownerRequest,
  });
  assert.equal(blocked.status(), 400);
  assert.match((await blocked.json()).error, /pending invitation/);
  await guest.waitForLoadState('networkidle');
  await guest.getByText('Dismiss this invitation').click();
  await guest.getByRole('heading', { name: 'Join your team' }).waitFor();
  await guest.waitForLoadState('networkidle');
  await check(guest, 'fallback');
  const entry = guest.getByLabel('Organization invite link');
  await entry.fill('https://example.invalid/join/test');
  await guest.getByText('Review invitation').click();
  await guest.getByText(/Paste the full ZeitPal link/).waitFor();
  await entry.fill(url);
  await guest.getByText('Review invitation').click();
  await guest.getByText('Join organization', { exact: true }).waitFor();
  await guest.waitForLoadState('networkidle');
  console.log(
    'PASS dropped callback, owner page and API guards, dismissal and safe invite recovery',
  );
  await check(guest, 'confirm');
  await guest.getByText('Join organization', { exact: true }).click();
  await guest
    .getByRole('heading', { name: 'What would you like to track?' })
    .waitFor();
  assert(
    !(await guest.context().cookies()).some((c) => c.name === 'zeitpal-join'),
  );
  const pick = async (page, mode) => {
    await page
      .getByRole('heading', { name: 'What would you like to track?' })
      .waitFor();
    await page.waitForLoadState('networkidle');
    const next = page.getByRole('button', { name: 'Continue' });
    assert(await next.isDisabled());
    if (mode !== 'activity')
      await page.getByRole('button', { name: /Holiday tracking/ }).click();
    if (mode !== 'leave')
      await page.getByRole('button', { name: /Work time tracking/ }).click();
    await check(page, 'choice-' + mode);
    await next.click();
    await page.getByText('Change my choices').waitFor();
  };
  await pick(guest, 'leave');
  await guest.getByText('Plan your time off').waitFor();
  assert.equal(await guest.getByText('Set up work time tracking').count(), 0);
  await check(guest, 'welcome');
  await guest.goto(base + '/home');
  await guest.getByText('Plan your time off').waitFor();
  await guest.waitForLoadState('networkidle');
  await guest.getByText('Open my dashboard').click();
  await guest.waitForURL(base + '/home');
  await guest.goto(url);
  await guest.waitForURL(base + '/home');
  await guest.goto(base + '/home/settings');
  await guest.getByText('Change what I track').click();
  const leaveChoice = guest.getByRole('button', { name: /Holiday tracking/ });
  await leaveChoice.waitFor();
  await guest.waitForLoadState('load');
  assert.equal(await leaveChoice.getAttribute('aria-pressed'), 'true');
  await guest.getByRole('button', { name: /Work time tracking/ }).click();
  await guest.getByRole('button', { name: 'Continue' }).click();
  await guest.getByText('Set up work time tracking').waitFor();
  await guest.getByText('Plan your time off').waitFor();
  assert.equal(await guest.locator('a[href$=".exe"]').count(), 0);
  await guest.getByText('Open my dashboard').click();
  await guest.waitForURL(base + '/home');
  console.log(
    'PASS member can update a saved holiday choice to both, without assigning tracking',
  );
  const denied = await guest.evaluate(
    async () =>
      (
        await fetch('/api/members/link', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': document.querySelector('meta[name="csrf-token"]')
              .content,
          },
          body: JSON.stringify({ org: 'pilot', action: 'read' }),
        })
      ).status,
  );
  assert.equal(denied, 403);
  console.log(
    'PASS sign-in callback, new member, guided leave onboarding, interrupted guide, returning sign-in and admin-only link',
  );
  const assigned = await account('assigned');
  await assigned.goto(url);
  await assigned.waitForLoadState('networkidle');
  await assigned.getByText('Join organization', { exact: true }).click();
  await pick(assigned, 'activity');
  assert.equal(await assigned.getByText('Plan your time off').count(), 0);
  await assigned.getByText('Connect your work computer').waitFor();
  for (const ext of ['.zip', '.exe'])
    await assigned.locator('a[href$="' + ext + '"]').waitFor();
  await check(assigned, 'assigned');
  await assigned.goto(base + '/home/activity');
  await assigned.getByText('Connect your work computer').waitFor();
  await assigned.waitForLoadState('networkidle');
  await assigned.getByText('Open App activity').click();
  await assigned.waitForURL(base + '/home/activity?org=pilot');
  await assigned.goto(url);
  await assigned.waitForURL(base + '/home/activity?org=pilot');
  await assigned.goto(base + '/home');
  await assigned.waitForURL(base + '/home/activity?org=pilot');
  const personal = await account('personal');
  await personal.goto(base + '/invite/personal-invite');
  await personal.waitForLoadState('networkidle');
  await personal.getByText('Join organization', { exact: true }).click();
  await pick(personal, 'both');
  await personal.getByText('Plan your time off').waitFor();
  await personal.getByText('Set up work time tracking').waitFor();
  await personal.getByText('Open my dashboard').click();
  await personal.waitForURL(base + '/home');
  console.log(
    'PASS work-only landing on repeat visits, combined leave and work guide for personal invite',
  );
  await personal.goto(base + '/join/not-real');
  await personal.getByText('This invitation is unavailable').waitFor();
  console.log(
    'PASS separate employee, existing assignment and downloads, personal invite, invalid link',
  );
} finally {
  await browser.close();
}
