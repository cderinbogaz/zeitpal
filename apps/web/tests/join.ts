import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  acceptInvitation,
  invitation,
  manageLink,
  memberContext,
} from '../lib/services/join';

async function main() {
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync('migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sql.exec(readFileSync('migrations/' + f, 'utf8'));
  sql.exec(readFileSync('tests/fixture.sql', 'utf8'));
  const db = {
    prepare(query: string) {
      const stmt = sql.prepare(query);
      return {
        bind(...args: string[]) {
          return {
            first: () => stmt.get(...args),
            run: () => ({ meta: stmt.run(...args) }),
          };
        },
      };
    },
    batch(ops: { run: () => unknown }[]) {
      sql.exec('BEGIN');
      try {
        const res = ops.map((op) => op.run());
        sql.exec('COMMIT');
        return res;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as CloudflareEnv['DB'];
  const link = (
    action: 'create' | 'pause' | 'resume' | 'read',
    id = 'tester',
  ) => manageLink(db, id, 'pilot', action);
  assert.equal(await link('create', 'newhire'), null);
  assert.equal((await link('read'))?.path, null);
  const [a, b] = await Promise.all([link('create'), link('create')]);
  assert(a?.path && a.path === b?.path);
  const token = a.path.split('/')[2]!;
  const user = { id: 'newhire', email: 'employee@example.invalid' };
  const join = () => acceptInvitation(db, 'join', token, user);
  sql.exec(
    "UPDATE organizations SET name='New name',slug='changed' WHERE id='pilot'; UPDATE organization_join_links SET created_at='2000-01-01'",
  );
  assert.equal((await invitation(db, 'join', token))?.name, 'New name');
  assert.equal((await link('pause'))?.enabled, false);
  assert.equal((await link('create'))?.enabled, false);
  assert((await join()).error);
  assert.equal((await link('resume'))?.path, a.path);
  assert((await acceptInvitation(db, 'join', 'not-a-link', user)).error);
  const [first, retry] = await Promise.all([join(), join()]);
  assert.equal(first.next, '/welcome/pilot');
  assert.equal(first.next, retry.next);
  assert.equal(first.role, 'member');
  assert.equal((await memberContext(db, user.id, 'pilot'))?.assigned, 0);
  assert.equal(await link('read', user.id), null);
  assert.equal(
    sql
      .prepare(
        "SELECT COUNT(*) n FROM leave_balances WHERE user_id='newhire' AND leave_type_id='lt_vacation'",
      )
      .get()?.n,
    1,
  );
  sql.exec('DELETE FROM member_welcome');
  await link('pause');
  assert.equal((await join()).next, '/home');
  await link('resume');
  sql.exec(
    "UPDATE organization_members SET status='inactive' WHERE user_id='newhire'",
  );
  assert((await join()).error?.includes('inactive'));
  sql.exec(`INSERT INTO teams(id,organization_id,name) VALUES('team','pilot','Models');
INSERT INTO users(id,email) VALUES('x','x@example.invalid'),('y','y@example.invalid'),('other','other@example.invalid');
INSERT INTO organizations(id,name,slug) VALUES('other','Other','other');
INSERT INTO organization_members(organization_id,user_id,role) VALUES('other','other','admin');
INSERT INTO activity_settings(org,enabled,timezone) VALUES('pilot',1,'UTC');
INSERT INTO organization_invites(id,email,token,role,organization_id,team_id,expires_at,invited_by) VALUES('one','X@example.invalid','personal','manager','pilot','team',datetime('now','+1 day'),'tester'),('two','y@example.invalid','personal2','employee','pilot',NULL,datetime('now','+1 day'),'tester');
INSERT INTO activity_invitations(invite,assigned) VALUES('one',0);`);
  const identity = (id: string) => ({ id, email: id + '@example.invalid' });
  assert.equal(await link('pause', 'other'), null);
  assert((await acceptInvitation(db, 'join', token, identity('other'))).error);
  assert(
    (await acceptInvitation(db, 'invite', 'personal', identity('y'))).error,
  );
  assert.equal(
    (await acceptInvitation(db, 'join', token, identity('x'))).role,
    'manager',
  );
  assert.equal((await memberContext(db, 'x', 'pilot'))?.assigned, 1);
  assert(
    sql
      .prepare(
        "SELECT 1 FROM team_members WHERE user_id='x' AND team_id='team'",
      )
      .get(),
  );
  assert(
    sql
      .prepare(
        "SELECT 1 FROM organization_invites WHERE id='one' AND accepted_at IS NOT NULL",
      )
      .get(),
  );
  assert.equal(
    (await acceptInvitation(db, 'invite', 'personal2', identity('y'))).next,
    '/welcome/pilot',
  );
  const current = await memberContext(db, 'x', 'pilot');
  assert(current);
  sql
    .prepare(
      "INSERT INTO member_tracking_preferences(member,mode) VALUES(?,'activity')",
    )
    .run(current.id);
  assert.equal((await memberContext(db, 'x', 'pilot'))?.mode, 'activity');
  assert.equal((await memberContext(db, 'y', 'pilot'))?.mode, 'both');
  sql.exec("UPDATE activity_settings SET enabled=0 WHERE org='pilot'");
  assert.equal((await memberContext(db, 'x', 'pilot'))?.mode, 'leave');
  assert.equal((await memberContext(db, 'x', 'pilot'))?.preference, null);
  assert.equal((await link('read'))?.path, a.path);
  assert.equal(
    sql
      .prepare(
        "SELECT COUNT(*) n FROM audit_logs WHERE action='join_link.create'",
      )
      .get()?.n,
    1,
  );
  console.log(
    'PASS persistent links, pause/resume, inactive members, concurrent joins, tenant isolation, assigned roles, teams, leave, tracking and personal invitations',
  );
}
void main();
