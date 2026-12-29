// Run with the isolated preview fixture and no Mailgun credentials.
import { encode } from 'next-auth/jwt';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import { chromium } from '../../e2e/node_modules/@playwright/test/index.mjs';

const base = 'http://localhost:8794';
const browser = await chromium.launch({ channel: 'chrome' });
const email = 'employee@example.invalid';
async function account(id, email) {
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(8500);
  for (const name of [
    'authjs.session-token',
    '__Secure-authjs.session-token',
  ]) {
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
  return page;
}
let grant;
const verifier = crypto.randomUUID() + crypto.randomUUID();
const challenge = createHash('sha256').update(verifier).digest('hex');
const server = createServer((req, res) => {
  const url = new URL(req.url, base);
  if (url.pathname === '/finish/' + challenge)
    grant = url.searchParams.get('grant');
  res.end('Back to ZeitPal');
});
try {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url =
    base +
    '/desktop/connect?port=' +
    server.address().port +
    '&challenge=' +
    challenge +
    '&platform=macos';
  const login = await browser.newPage();
  await login.goto(url);
  await login.waitForURL('**/auth/sign-in?**');
  assert.equal(
    new URL(login.url()).searchParams.get('callbackUrl'),
    url.slice(base.length),
  );
  const admin = await account('tester', 'test@example.invalid');
  await admin.goto(base + '/home/activity');
  await admin.getByLabel('Invite people to track app time').fill(email);
  await admin
    .getByRole('button', { name: 'Assign & send installation email' })
    .click();
  await admin.getByText(/Assigned, email failed/).waitFor();
  assert(
    await admin.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const wrong = await account('unassigned', 'unassigned@example.invalid');
  await wrong.goto(url);
  await wrong.getByText('No tracking assignment found').waitFor();
  const employee = await account('newhire', email);
  await employee.goto(url);
  await employee.waitForLoadState('networkidle');
  await employee
    .getByRole('button', { name: /Studio test.*start tracking/ })
    .click();
  await employee.getByText('Back to ZeitPal').waitFor({ timeout: 16000 });
  assert.equal(grant.length, 72);
  async function native(path, key, body, status = 200) {
    const response = await fetch(base + '/api/desktop/' + path, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + key,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status);
    return response.json();
  }
  const { access } = await native('token', grant, { verifier });
  const { id, started } = await native('sessions', access, {
    id: crypto.randomUUID(),
  });
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const privateApp = 'PrivateCAD' + Date.now();
  await native('events', access, {
    id,
    start: started,
    seq: 1,
    parts: [{ kind: 'app', app: privateApp, ms: 2000 }],
    state: 'stopped',
  });
  for (const url of ['/home', '/home/activity']) {
    await employee.goto(base + url);
    await employee
      .getByText(
        'Only organization admins can see the apps used and time per app.',
      )
      .waitFor();
    await employee.getByText('00:00:02', { exact: true }).waitFor();
    assert(!(await employee.locator('body').innerText()).includes(privateApp));
    assert.equal(await employee.getByLabel('Report day').count(), 0);
  }
  const results = await employee.evaluate(async () => {
    const call = async (action, params = {}) => {
      const res = await fetch('/api/activity', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': document.querySelector('meta[name="csrf-token"]')
            .content,
        },
        body: JSON.stringify({ action, org: 'pilot', ...params }),
      });
      return { status: res.status, data: await res.json() };
    };
    const me = (await call('organizations')).data.orgs.find(
      (o) => o.org === 'pilot',
    );
    const date = (await call('info')).data.today;
    return Promise.all([
      call('latest'),
      call('report', { date, member: me.id }),
      call('team', { date }),
    ]);
  });
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 403, 403],
  );
  assert(!JSON.stringify(results).includes(privateApp));
  assert.equal(results[0].data.session.tracked, 2000);
  assert(!('bucket' in results[0].data.session));
  const row = admin.getByRole('listitem').filter({ hasText: email });
  await row.getByText('Connected', { exact: true }).waitFor({ timeout: 24000 });
  const details = admin
    .locator('details')
    .filter({ has: admin.locator('summary', { hasText: 'New member' }) })
    .filter({ hasText: privateApp });
  await details.locator('summary').click({ timeout: 20000 });
  await details.getByText(privateApp, { exact: true }).waitFor();
  console.log('PASS only the admin can read app names and per-app time');
  admin.on('dialog', (dialog) => dialog.accept());
  await row.getByText('Remove tracking').click();
  await row.getByText('Unassigned').waitFor();
  await native('current', access, {}, 401);
  await employee.goto(url);
  await employee.getByText('No tracking assignment found').waitFor();
  console.log(
    'Passed desktop callback, assignment, delivery failure, account mismatch, workspace sign-in, connection and removal',
  );
} finally {
  server.close();
  await browser.close();
}
