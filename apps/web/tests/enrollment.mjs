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
  page.setDefaultTimeout(12000);
  await page.route('https://www.googletagmanager.com/**', (route) =>
    route.abort(),
  );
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
  const panel = admin.getByRole('region', { name: 'Project tracking' });
  const code = 'ZP' + Date.now();
  const project = 'Courtyard ' + code;
  const file = code + ' Roof.dwg';
  await panel
    .getByRole('button', {
      name: /Set up project tracking|Manage project tracking/,
    })
    .click();
  await panel.getByLabel('Track design filenames', { exact: false }).check();
  await panel.getByLabel('Filename contains').first().fill(code);
  await panel.getByLabel('Project name').first().fill(project);
  await panel.getByText('Save project settings').click();
  await panel.getByText('Project settings saved.').waitFor();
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
    parts: [
      { kind: 'app', app: privateApp, ms: 500 },
      { kind: 'app', app: 'AutoCAD', file, ms: 1000 },
      { kind: 'app', app: 'Blender', file: code + ' Render.blend', ms: 500 },
    ],
    state: 'stopped',
  });
  for (const url of ['/home', '/home/activity']) {
    await employee.goto(base + url);
    if (url === '/home') {
      await employee.waitForLoadState('networkidle');
      if (new URL(employee.url()).pathname === '/welcome/pilot') {
        await employee
          .getByRole('button', { name: /Holiday tracking/ })
          .click();
        await employee
          .getByRole('button', { name: /Work time tracking/ })
          .click();
        await employee.getByRole('button', { name: 'Continue' }).click();
        await employee.getByText('Your desktop is connected').waitFor();
        await employee.getByText('Open my dashboard').click();
        await employee.waitForURL(base + '/home');
      }
    }
    await employee
      .getByText(
        'Only organization admins can see the apps used and time per app.',
      )
      .waitFor();
    await employee.getByText('00:00:02', { exact: true }).waitFor();
    assert(!(await employee.locator('body').innerText()).includes(privateApp));
    assert.equal(await employee.getByLabel('Report day').count(), 0);
    assert.equal(
      await employee.getByText('Project time', { exact: true }).count(),
      0,
    );
    assert(!(await employee.locator('body').innerText()).includes(code));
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
      return {
        status: res.status,
        data: await res.json(),
        cache: res.headers.get('cache-control'),
      };
    };
    const me = (await call('organizations')).data.orgs.find(
      (o) => o.org === 'pilot',
    );
    const date = (await call('info')).data.today;
    return Promise.all([
      call('latest'),
      call('report', { date, member: me.id }),
      call('team', { date }),
      call('info'),
      call('saveProjects', { enabled: true, rules: [] }),
    ]);
  });
  assert.deepEqual(
    results.map((r) => r.status),
    [200, 403, 403, 200, 403],
  );
  assert(!JSON.stringify(results).includes(privateApp));
  assert(!JSON.stringify(results).includes(code));
  assert.equal(results[0].data.session.tracked, 2000);
  assert.match(results[0].cache, /no-store/);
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
  await panel
    .getByLabel('Filter projects by architect')
    .selectOption({ label: 'New member' });
  const group = panel.locator('details').filter({ hasText: project });
  await group.locator('summary').click();
  await group.getByText(file, { exact: true }).waitFor();
  await group.getByText(code + ' Render.blend', { exact: true }).waitFor();
  assert((await group.locator('summary').innerText()).includes('00:00:01'));
  assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await panel.screenshot({ path: '/tmp/zp-ep-project4.png' });
  await panel.getByRole('button', { name: 'Manage project tracking' }).click();
  await panel.getByLabel('Track design filenames', { exact: false }).uncheck();
  await panel.getByText('Save project settings').click();
  await panel.getByText('Design filenames · Off').waitFor();
  console.log(
    'PASS admin-only project controls, live files across apps, employee filter and mobile layout',
  );
  // Change the role through Members while the employee keeps the same tab open.
  const memberId = results[3].data.people[0].id;
  async function setRole(role) {
    const status = await admin.evaluate(
      async ({ memberId, role }) =>
        (
          await fetch('/api/members/' + memberId, {
            method: 'PATCH',
            headers: {
              'content-type': 'application/json',
              'x-csrf-token': document.querySelector('meta[name="csrf-token"]')
                .content,
            },
            body: JSON.stringify({ role }),
          })
        ).status,
      { memberId, role },
    );
    assert.equal(status, 200);
  }
  const current = employee.getByRole('region', {
    name: 'Your latest desktop session',
  });
  await setRole('admin');
  await current
    .getByText(privateApp, { exact: true })
    .waitFor({ timeout: 24000 });
  await employee.getByLabel('Report day').waitFor();
  await setRole('manager');
  await employee
    .getByLabel('Report day')
    .waitFor({ state: 'detached', timeout: 24000 });
  await current.getByText('00:00:02', { exact: true }).waitFor();
  assert(!(await employee.locator('body').textContent()).includes(privateApp));
  assert(!(await employee.locator('body').textContent()).includes(code));
  await setRole('member');
  console.log(
    'PASS open dashboard updates on promotion and removes app and project details on demotion',
  );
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
