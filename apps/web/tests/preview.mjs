// Isolated wrangler dev fixture only. No production cookies or credentials.
import { encode } from 'next-auth/jwt';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const site = 'http://127.0.0.1:8794';
const salt = 'authjs.session-token';
const token = await encode({
  secret: 'isolated-test-only-zeitpal-fixture-secret',
  salt,
  token: {
    id: 'tester',
    sub: 'tester',
    email: 'test@example.invalid',
    name: 'Test member',
  },
});
const secure = '__Secure-' + salt;
const cookie =
  salt +
  '=' +
  token +
  '; ' +
  secure +
  '=' +
  (await encode({
    secret: 'isolated-test-only-zeitpal-fixture-secret',
    salt: secure,
    token: {
      id: 'tester',
      sub: 'tester',
      email: 'test@example.invalid',
      name: 'Test member',
    },
  }));
const page = await fetch(site + '/home/activity', {
  headers: { cookie },
  redirect: 'manual',
});
console.log('activity', page.status, page.headers.get('location'));
const csrf = page.headers
  .getSetCookie()
  .find((c) => c.startsWith('csrfSecret='))
  ?.split(';')[0];
const html = await page.text();
const field =
  html.match(/name="csrf-token" content="([^"]*)"/)?.[1] ||
  page.headers.get('x-csrf-token');
console.log('csrf', !!field, !!csrf);
async function post(path, payload, key) {
  const r = await fetch(site + '/api/' + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(path === 'activity'
        ? { cookie: cookie + '; ' + csrf, 'x-csrf-token': field }
        : key
          ? { authorization: 'Bearer ' + key }
          : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  console.log(path, payload.action || '', r.status, data.error || '');
  assert.equal(r.status, 200);
  return data;
}
const web = (action, opts = {}) =>
  post('activity', { action, org: 'pilot', member: 'member', ...opts });
await web('organizations');
await web('settings', { enabled: true, timezone: 'Europe/Istanbul' });
await web('allow', { enabled: true });
if (process.argv[2] === 'verify') {
  const info = await web('info');
  const { totals } = await web('team', { date: info.today });
  console.log(
    'Open sessions',
    info.devices.filter((d) => d.session).length,
    'apps',
    Object.keys(totals.member).filter((x) => x.startsWith('app:')).length,
    'paused',
    totals.member.paused,
    'unknown',
    totals.member.unknown,
  );
  assert(totals.member.paused > 0);
  assert(!info.devices.some((d) => d.session));
  process.exit(0);
}
const verifier = crypto.randomUUID() + crypto.randomUUID();
const challenge = createHash('sha256').update(verifier).digest('hex');
const { grant } = await web('connect', { challenge, platform: 'macos' });
const { access } = await post('desktop/token', { verifier }, grant);
const { id, started } = await post(
  'desktop/sessions',
  { id: crypto.randomUUID() },
  access,
);
if (process.argv[2] === 'live') {
  const { liveSession } = await import('./live-session.mjs');
  try {
    await liveSession({ cookie, post, access, id, started });
  } finally {
    await post('desktop/revoke', {}, access);
  }
  process.exit(0);
}
await new Promise((resolve) => setTimeout(resolve, 1000));
await post(
  'desktop/events',
  {
    id,
    seq: 1,
    start: started,
    parts: [{ ms: 1000, kind: 'app', app: 'AutoCAD' }],
    state: 'stopped',
  },
  access,
);
const { today } = await web('info');
const { totals } = await web('team', { date: today });
assert(totals.member['app:AutoCAD'] >= 1000);
await post('desktop/revoke', {}, access);
