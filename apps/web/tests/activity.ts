import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { service } from '../lib/services/activity';
import type { EmailOptions } from '../lib/services/email.service';
import { enrollment } from '../lib/services/enrollment';

const sql = new DatabaseSync(':memory:');
for (const f of [
  ...readdirSync('migrations')
    .filter((x) => x.endsWith('.sql'))
    .sort(),
  '0006_activity.sql',
])
  sql.exec(readFileSync('migrations/' + f, 'utf8'));
for (const id of ['a', 'b']) {
  sql
    .prepare('insert into organizations(id,name,slug) values(?,?,?)')
    .run(id, id, id);
  sql.prepare('insert into users(id,email) values(?,?)').run(id, id);
  sql
    .prepare(
      "insert into organization_members(id,organization_id,user_id,role) values(?,?,?,'admin')",
    )
    .run(id, id, id);
}
sql.exec(
  "insert into work_sessions values('1','a','dev',0,0,'running',0,null)",
);
assert.throws(() =>
  sql.exec(
    "insert into work_sessions values('2','a','dev',0,0,'running',0,null)",
  ),
);
sql.exec('delete from work_sessions');
console.log('schema and open-session constraint passed');

const db = {
  prepare(query: string) {
    const stmt = sql.prepare(query);
    return {
      bind(...values: string[]) {
        const run = () => ({ meta: stmt.run(...values) });
        return {
          run,
          first: () => stmt.get(...values),
          all: () => ({ results: stmt.all(...values) }),
        };
      },
    };
  },
  batch(ops: { run: () => unknown }[]) {
    sql.exec('BEGIN');
    try {
      const res = ops.map((o) => o.run());
      sql.exec('COMMIT');
      return res;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  },
};
async function tests() {
  const start = Date.parse('2026-01-01T09:00Z');
  const api = service(db, start);
  const web = (action: string, params = {}) =>
    api.web('a', { action, org: 'a', member: 'a', ...params });
  await assert.rejects(web('info', { org: 'b' }));
  await assert.rejects(web('approve'));
  await web('settings', { enabled: true, timezone: 'UTC' });
  async function checkInvites() {
    const env = { DB: db } as unknown as CloudflareEnv;
    const emails = [
      'New@Example.invalid',
      'new@example.invalid',
      'person@example.invalid',
    ];
    const input = { org: 'a', action: 'assign', emails };
    const mail: EmailOptions[] = [];
    const send = async (_: CloudflareEnv, options: EmailOptions) => {
      mail.push(options);
    };
    await assert.rejects(enrollment(env, 'b', input, send));
    assert.equal(mail.length, 0);
    await enrollment(env, 'a', input, send);
    assert.equal(mail.length, 2);
    assert.equal(mail[0]?.to, 'new@example.invalid');
    assert(!mail[0]?.text.includes('person@example.invalid'));
    for (const m of mail) {
      assert.match(m.text, /ZeitPal-Windows-x64.exe/);
      assert.match(m.html, /ZeitPal-macOS-arm64.zip/);
      assert.match(m.text, /automatically/);
    }
    await enrollment(env, 'a', input, send);
    assert.equal(mail.length, 2);
    await enrollment(env, 'a', { ...input, action: 'cancelInvite' }, send);
    assert.equal(
      sql.prepare('SELECT count(*) n FROM organization_invites').get()?.n,
      0,
    );
    await enrollment(env, 'a', input, async () => {
      throw new Error('no delivery');
    });
    assert.equal(
      sql
        .prepare(
          "SELECT COUNT(*) n FROM activity_notices WHERE status='failed'",
        )
        .get()?.n,
      2,
    );
    await enrollment(env, 'a', input, send);
    assert.equal(mail.length, 4);
    await service(db).web('a', {
      action: 'settings',
      org: 'a',
      enabled: false,
      timezone: 'UTC',
    });
    assert.equal(
      sql.prepare('SELECT count(*) n FROM organization_invites').get()?.n,
      0,
    );
    assert.equal(
      sql.prepare('SELECT count(*) n FROM activity_invitations').get()?.n,
      0,
    );
    console.log(
      'Assignment permissions, installation links, duplicate suppression, failure, retry, cancellation and disabling passed',
    );
  }
  await checkInvites();
  await web('settings', { enabled: true, timezone: 'UTC' });
  await web('allow', { enabled: true });
  assert.equal(((await web('latest')) as { session: unknown }).session, null);
  await assert.rejects(web('latest', { org: 'b' }));
  const call = async (action: string, data = {}, key = '', time = start) =>
    service(db, time).desktop(action, data, key, 'test') as Promise<
      Record<string, string>
    >;
  await assert.rejects(call('pair', { platform: 'macos' }));
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const challenge = createHash('sha256').update(verifier).digest('hex');
  const { grant } = (await web('connect', {
    challenge,
    platform: 'macos',
  })) as { grant: string };
  await assert.rejects(call('token', { verifier: 'x'.repeat(72) }, grant));
  const tokens = await call('token', { verifier }, grant);
  await assert.rejects(call('token', { verifier }, grant));
  let { access, refresh } = await call('refresh', {}, tokens.refresh);
  await assert.rejects(call('refresh', {}, tokens.refresh));
  await assert.rejects(call('current', {}, tokens.access));
  console.log(
    'eligibility, tenant boundary, browser sign-in, replay and rotation passed',
  );
  const id = crypto.randomUUID();
  await call('sessions', { id }, access);
  await call('sessions', { id }, access);
  await assert.rejects(call('sessions', { id: crypto.randomUUID() }, access));
  let t = start;
  for (const [seq, state, parts] of [
    [
      1,
      'paused',
      [
        ['AutoCAD', 40],
        ['Chrome', 20],
      ],
    ],
    [2, 'running', [['paused', 10]]],
    [
      3,
      'stopped',
      [
        ['WhatsApp', 10],
        ['idle', 10],
      ],
    ],
  ] as const) {
    const e = {
      id,
      seq,
      start: t,
      state,
      parts: parts.map(([app, n]) => {
        t += n * 60000;
        return {
          ms: n * 60000,
          ...(['idle', 'paused'].includes(app)
            ? { kind: app }
            : { kind: 'app', app }),
        };
      }),
    };
    ({ access, refresh } = await call('refresh', {}, refresh, t));
    await assert.rejects(call('events', { ...e, seq: seq + 1 }, access, t));
    await call('events', e, access, t);
    await call('events', e, access, t);
    await assert.rejects(call('events', { ...e, start: t }, access, t));
  }
  const report = (await web('team', { date: '2026-01-01' })) as {
    totals: Record<string, Record<string, number>>;
  };
  assert.deepEqual(
    { ...report.totals.a },
    {
      'app:AutoCAD': 2400000,
      'app:Chrome': 1200000,
      paused: 600000,
      'app:WhatsApp': 600000,
      idle: 600000,
    },
  );
  const latest = async () =>
    (
      (await web('latest')) as {
        session: {
          state: string;
          bucket: Record<string, number>;
          revision: string;
        };
      }
    ).session;
  const stopped = await latest();
  assert.equal(stopped.state, 'stopped');
  assert.deepEqual({ ...stopped.bucket }, { ...report.totals.a });
  assert.deepEqual(await web('latest', { known: stopped.revision }), {
    unchanged: true,
  });
  await assert.rejects(web('report', { member: 'b' }));
  const projectId = crypto.randomUUID();
  const session = await call('sessions', { id: projectId }, access, t);
  assert.equal(session.files, false);
  const interval = {
    kind: 'app',
    ms: 1000,
    app: 'AutoCAD',
    file: 'ZP42 Roof.dwg',
  };
  const upload = {
    id: projectId,
    seq: 1,
    start: t,
    state: 'running',
    parts: [interval],
  };
  await call('events', upload, access, t + 1000);
  assert(!JSON.stringify(await latest()).includes('ZP42'));
  const rules = [
    { match: 'ZP', name: 'Other' },
    { match: 'zp42', name: 'Courtyard' },
  ];
  await assert.rejects(web('saveProjects', { org: 'b', enabled: true, rules }));
  await assert.rejects(
    web('saveProjects', {
      enabled: true,
      rules: [...rules, { match: 'ZP42', name: 'Duplicate' }],
    }),
  );
  await web('saveProjects', { enabled: true, rules });
  await call('events', upload, access, t + 1000);
  const second = {
    ...upload,
    seq: 2,
    start: t + 1000,
    parts: [
      interval,
      { ...interval, app: 'Blender', file: 'ZP42 Render.blend' },
      { ...interval, file: 'Unsorted.dwg' },
    ],
    state: 'stopped',
  };
  for (const part of [
    { ...interval, file: '/client/Plan.dwg' },
    { ...interval, file: 'C:\\Plan.dwg' },
    { ...interval, app: 'Chrome' },
    { ...interval, file: 'plan.exe' },
  ]) {
    await assert.rejects(
      call('events', { ...second, parts: [part] }, access, t + 4000),
    );
  }
  const accepted = await call('events', second, access, t + 4000);
  assert.equal(accepted.files, true);
  const breakdown = (await web('team', { date: '2026-01-01' })) as {
    projects: { name: string | null; ms: number; files: unknown[] }[];
  };
  assert.deepEqual(
    breakdown.projects.map((p) => [p.name, p.ms, p.files.length]),
    [
      ['Courtyard', 2000, 2],
      [null, 1000, 1],
    ],
  );
  const last = await latest();
  assert.equal(last.bucket['app:AutoCAD'], 3000);
  assert.equal(last.bucket['app:Blender'], 1000);
  assert(JSON.stringify(last).includes('Courtyard'));
  // Same signed-in account, same recorded session, four non-admin roles.
  // A previously returned admin revision must not keep the old report alive.
  for (const role of ['member', 'employee', 'manager', 'hr']) {
    sql
      .prepare("UPDATE organization_members SET role=? WHERE id='a'")
      .run(role);
    const redacted = (await web('latest', { known: last.revision })) as {
      session: { tracked: number };
    };
    assert.equal(redacted.session.tracked, 4000);
    assert(!('bucket' in redacted.session));
    assert(!('projects' in redacted.session));
    const views = [
      redacted,
      await web('info'),
      await web('emailPreferences'),
      await web('organizations'),
    ];
    assert.doesNotMatch(
      JSON.stringify(views),
      /AutoCAD|Blender|Courtyard|ZP42|\.dwg|\.blend/i,
    );
    for (const action of [
      'team',
      'report',
      'saveProjects',
      'settings',
      'allow',
    ]) {
      await assert.rejects(
        web(action, {
          date: '2026-01-01',
          enabled: true,
          rules: [],
          timezone: 'UTC',
        }),
        { status: 403 },
      );
    }
    await assert.rejects(web('team', { org: 'b', date: '2026-01-01' }), {
      status: 403,
    });
  }
  sql.exec("UPDATE organization_members SET role='admin' WHERE id='a'");
  assert.equal((await latest()).bucket['app:AutoCAD'], 3000);
  console.log(
    'PASS member, employee, manager and HR totals only, admin restoration and tenant isolation',
  );
  await web('saveProjects', {
    enabled: false,
    rules: [{ match: '42', name: 'Renamed' }],
  });
  await call('events', second, access, t + 4000);
  assert(
    JSON.stringify(await web('latest', { known: last.revision })).includes(
      'Renamed',
    ),
  );
  console.log(
    'Project opt-in, path rejection, app allowlist, replay, grouping and rule changes passed',
  );
  // A single batch spanning local midnight and the spring-forward day.
  await web('settings', { enabled: true, timezone: 'Europe/Berlin' });
  const spring = Date.parse('2026-03-28T22:30:00Z');
  const hour = 3600000;
  sql
    .prepare(
      "INSERT INTO work_sessions VALUES('dst','a','test',?,?,'stopped',1,null)",
    )
    .run(spring, spring + 24 * hour);
  sql
    .prepare("INSERT INTO work_events VALUES('dst',1,?,?,?)")
    .run(
      spring,
      spring + 24 * hour,
      JSON.stringify({ parts: [{ kind: 'idle', ms: 24 * hour }] }),
    );
  assert.deepEqual((await latest()).bucket, { idle: 24 * hour });
  assert.notEqual((await latest()).revision, stopped.revision);
  for (const [date, hours] of [
    ['2026-03-28', 0.5],
    ['2026-03-29', 23],
    ['2026-03-30', 0.5],
  ] as const) {
    const result = (await web('team', { date })) as {
      totals: { a: { idle: number } };
    };
    assert.equal(result.totals.a.idle, hours * hour);
  }
  console.log('Midnight and daylight-saving split passed');
  await web('settings', { enabled: true, timezone: 'Asia/Tokyo' });
  await assert.rejects(web('team', { org: 'b', date: '2026-01-01' }));
  sql.exec("UPDATE organization_members SET role='employee' WHERE id='a'");
  await assert.rejects(web('team', { date: '2026-01-01' }));
  await assert.rejects(web('saveProjects', { enabled: true, rules }));
  assert(!JSON.stringify(await web('info')).includes('Renamed'));
  await assert.rejects(web('settings', { enabled: false, timezone: 'UTC' }));
  sql.exec("UPDATE organization_members SET role='admin' WHERE id='a'");
  await web('allow', { enabled: false });
  await assert.rejects(web('latest'));
  await assert.rejects(call('current', {}, access));
  const { cleanup } = await import('../activity-cleanup.mjs');
  await cleanup(db, start + 132 * 86400000);
  assert.equal(sql.prepare('select 1 from work_events').get(), undefined);
  assert.equal(sql.prepare('select 1 from work_sessions').get(), undefined);
  console.log(
    'fixture, duplicate starts, sequence gaps, replay, reports and revocation passed',
  );
}
tests();
