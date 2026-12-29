import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { service } from '../lib/services/activity';
import { deliver } from '../lib/services/digest';
import { defaults, summary } from '../lib/services/digest-model';
import type { EmailOptions } from '../lib/services/email.service';

const sql = new DatabaseSync(':memory:');
for (const file of readdirSync('migrations')
  .filter((s) => s.endsWith('.sql'))
  .sort())
  sql.exec(readFileSync('migrations/' + file, 'utf8'));
const db = {
  prepare(s: string) {
    const stmt = sql.prepare(s);
    function bind(...v: string[]) {
      return {
        bind,
        run: () => ({ meta: stmt.run(...v) }),
        all: () => ({ results: stmt.all(...v) }),
        first: () => stmt.get(...v),
      };
    }
    return bind();
  },
  batch(ops: { run: () => unknown }[]) {
    return ops.map((op) => op.run());
  },
};
async function test() {
  const now = Date.parse('2026-05-14T15:00Z'),
    hour = 3600000;
  const env = { DB: db } as unknown as CloudflareEnv;
  sql.exec(
    "INSERT INTO organizations(id,name,slug) VALUES('org','Studio','org'),('out','Other','out')",
  );
  for (const id of ['owner', 'admin', 'member', 'outside', 'removed']) {
    sql
      .prepare('INSERT INTO users(id,email,name) VALUES(?,?,?)')
      .run(id, id + '@example.invalid', id);
    sql
      .prepare(
        'INSERT INTO organization_members(id,user_id,organization_id,role,status) VALUES(?,?,?,?,?)',
      )
      .run(
        id,
        id,
        id === 'outside' ? 'out' : 'org',
        id === 'member' ? 'employee' : 'admin',
        id === 'removed' ? 'inactive' : 'active',
      );
    sql.prepare('INSERT INTO activity_members VALUES(?)').run(id);
    sql
      .prepare("INSERT INTO work_sessions VALUES(?,?,?, ?,?,'stopped',1,null)")
      .run(id, id, id, now - 2 * hour, now);
    sql.prepare('INSERT INTO work_events VALUES(?,1,?,?,?)').run(
      id,
      now - 2 * hour,
      now,
      JSON.stringify({
        parts: [
          {
            kind: 'app',
            app: id === 'member' ? 'Revit' : id + ' app',
            file: id === 'member' ? 'ZP42 Roof.rvt' : undefined,
            ms: 2 * hour,
          },
        ],
      }),
    );
  }
  sql.exec(
    "INSERT INTO activity_settings(org,timezone,enabled) VALUES('org','Europe/Istanbul',1);INSERT INTO workspace_preferences VALUES('org','owner','activity',NULL,0)",
  );
  const config = {
    ...defaults,
    focus: 'Revit, SketchUp',
    target: 60,
    subject: 'Studio day',
    intro: '<strong>Editable</strong>',
  };
  const web = (id: string, action: string) =>
    service(db, now).web(id, {
      action,
      org: 'org',
      digest: config,
      enabled: false,
    });
  await assert.rejects(web('admin', 'saveEmail'));
  await assert.rejects(web('outside', 'emailPreferences'));
  await web('owner', 'saveEmail');
  await service(db, now).web('owner', {
    org: 'org',
    action: 'saveProjects',
    enabled: true,
    rules: [{ match: 'ZP42', name: 'Courtyard' }],
  });
  const employee = service(db, now);
  const view = (action: string, opts = {}) =>
    employee.web('member', {
      org: 'org',
      member: 'member',
      date: '2026-05-14',
      action,
      ...opts,
    });
  await assert.rejects(view('report'));
  await assert.rejects(view('team'));
  await assert.rejects(view('report', { member: 'owner' }));
  const latest = (await view('latest')) as { session: { tracked: number } };
  assert.equal(latest.session.tracked, 2 * hour);
  assert(!JSON.stringify(latest).includes('bucket'));
  for (const response of [
    latest,
    await view('emailPreferences'),
    await view('info'),
  ]) {
    assert(
      !/ZP42|Courtyard|Revit|SketchUp|owner app|admin app/.test(
        JSON.stringify(response),
      ),
    );
  }
  const ownerView = await service(db, now).web('owner', {
    action: 'report',
    org: 'org',
    member: 'member',
    date: '2026-05-14',
  });
  assert(JSON.stringify(ownerView).includes('Revit'));
  const sent: EmailOptions[] = [];
  const mail = async (_env: CloudflareEnv, options: EmailOptions) => {
    sent.push(options);
  };
  await deliver(env, now - 1, mail);
  assert.equal(sent.length, 0);
  await Promise.all([deliver(env, now, mail), deliver(env, now, mail)]);
  await deliver(env, now + 900000, mail);
  assert.equal(sent.length, 4);
  const team = sent.find((x) => x.subject.startsWith('Team'))!;
  assert.equal(team.to, 'owner@example.invalid');
  assert(
    team.text.includes('Review: below') &&
      team.text.includes('Revit') &&
      team.text.includes('Courtyard') &&
      !team.text.includes('Roof.rvt') &&
      !team.text.includes('removed') &&
      !team.text.includes('outside'),
  );
  assert(
    team.html.includes('&lt;strong&gt;Editable') &&
      team.subject.includes('Studio day'),
  );
  const member = sent.find((x) => x.to === 'member@example.invalid')!;
  assert(
    !member.text.includes('admin app') &&
      !member.text.includes('Review: below') &&
      member.text.includes('02:00:00 tracked') &&
      !/ZP42|Courtyard|Revit|SketchUp|Focus|review:|%/i.test(
        member.text + member.html,
      ),
  );
  assert(!summary({ 'app:Chrome': 100 }, config).review);
  await web('member', 'personalEmail');
  sql.exec("UPDATE organization_members SET role='employee' WHERE id='owner'");
  sent.length = 0;
  await deliver(env, now + 24 * hour, mail);
  assert.deepEqual(sent.map((x) => x.to).sort(), [
    'admin@example.invalid',
    'owner@example.invalid',
  ]);
  assert(
    sent.every(
      (x) => x.text.includes('No synced time') && !x.text.includes('Review:'),
    ),
  );
  // Exercise the real Mailgun adapter without allowing a network request.
  const originalFetch = globalThis.fetch;
  const envelopes: FormData[] = [];
  globalThis.fetch = async (_url, init) => {
    assert(init?.body instanceof FormData);
    envelopes.push(init.body);
    return new Response('{}', { status: 200 });
  };
  try {
    await deliver({ ...env, MAILGUN_API_KEY: 'fixture' }, now + 72 * hour);
    assert.equal(envelopes.length, 2);
    for (const form of envelopes) {
      assert(String(form.get('to')).endsWith('@example.invalid'));
      assert(
        String(form.get('html')).includes('Open report and email settings'),
      );
      assert(String(form.get('text')).includes('No synced time'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  let fails = 1;
  await deliver(env, now + 48 * hour, async (e, m) => {
    if (fails-- > 0) throw new Error('mock rejection');
    await mail(e, m);
  });
  await deliver(env, now + 48 * hour + 900000, mail);
  assert.equal(sent.length, 4);
  console.log(
    'Passed local time, duplicate cron, owner isolation, staff privacy, opt-out, no data, target, escaping and retry checks',
  );
}
test();
