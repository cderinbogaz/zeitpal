import { formatInTimeZone } from 'date-fns-tz';

import { service } from './activity';
import { digestSchema, message } from './digest-model';
import { sendEmail } from './email.service';

type Workspace = {
  org: string;
  owner: string;
  digest: string;
  timezone: string;
  name: string;
  changed: number;
};
type Recipient = { id: string; email: string; name: string; optout: number };
export async function deliver(
  env: CloudflareEnv,
  now = Date.now(),
  send = sendEmail,
) {
  const db = env.DB;
  const orgs = await db
    .prepare(
      `SELECT w.*,s.timezone,o.name FROM workspace_preferences w JOIN activity_settings s ON s.org=w.org AND s.enabled=1 JOIN organizations o ON o.id=w.org WHERE w.digest IS NOT NULL`,
    )
    .all();
  for (const workspace of orgs.results as Workspace[]) {
    try {
      await run(workspace);
    } catch {
      console.error('Digest job failed for workspace', workspace.org);
    }
  }
  async function run({
    org,
    owner,
    digest,
    timezone,
    name,
    changed,
  }: Workspace) {
    const config = digestSchema.parse(JSON.parse(digest));
    if (!config.personal && !config.team) return;
    const day = formatInTimeZone(now, timezone, 'yyyy-MM-dd');
    const hour = Number(formatInTimeZone(now, timezone, 'HH'));
    if (
      hour < config.hour ||
      formatInTimeZone(changed, timezone, 'yyyy-MM-dd-HH') >
        day + '-' + String(config.hour).padStart(2, '0')
    )
      return;
    const people = (
      await db
        .prepare(
          `SELECT m.id,u.email,COALESCE(u.name,u.email) name,x.member IS NOT NULL optout FROM organization_members m JOIN users u ON u.id=m.user_id JOIN activity_members a ON a.member=m.id LEFT JOIN digest_optouts x ON x.member=m.id WHERE m.organization_id=? AND m.status='active' ORDER BY name`,
        )
        .bind(org)
        .all()
    ).results as Recipient[];
    if (!people.length) return;
    const recipients = people
      .filter((p) => config.personal && !p.optout)
      .map((p) => ({ id: p.id, team: false }));
    if (owner && config.team) recipients.unshift({ id: owner, team: true });
    const prior = (
      await db
        .prepare(
          'SELECT member,audience FROM digest_deliveries WHERE org=? AND day=? AND (state=? OR attempts>=3 OR (state=? AND updated>?))',
        )
        .bind(org, day, 'sent', 'sending', now - 900000)
        .all()
    ).results as { member: string; audience: string }[];
    const pending = recipients.filter(
      (p) =>
        !prior.some(
          (d) =>
            d.member === p.id && d.audience === (p.team ? 'team' : 'personal'),
        ),
    );
    if (!pending.length) return;
    const { totals, projects } = await service(db, now).report(org, null, day);
    const entries = people.map((p) => ({
      id: p.id,
      name: p.name,
      bucket: totals[p.id],
      projects: projects
        .map((project) => ({
          name: project.name,
          ms: project.files.reduce(
            (sum, f) => sum + (f.member === p.id ? f.ms : 0),
            0,
          ),
        }))
        .filter((project) => project.ms > 0)
        .sort((a, b) => b.ms - a.ms),
    }));
    for (const { id, team } of pending) {
      const audience = team ? 'team' : 'personal';
      const target = (await db
        .prepare(
          `SELECT u.email FROM organization_members m JOIN users u ON u.id=m.user_id JOIN workspace_preferences w ON w.org=m.organization_id JOIN activity_settings s ON s.org=w.org AND s.enabled=1 WHERE m.id=? AND w.org=? AND m.status='active' AND w.changed=? AND ${team ? "m.id=w.owner AND m.role='admin'" : 'EXISTS(SELECT 1 FROM activity_members WHERE member=m.id) AND NOT EXISTS(SELECT 1 FROM digest_optouts WHERE member=m.id)'}`,
        )
        .bind(id, org, changed)
        .first()) as { email: string } | null;
      if (!target) continue;
      const key = [org, day, id, audience];
      const claim = await db
        .prepare(
          `INSERT INTO digest_deliveries(org,day,member,audience,state,updated) VALUES(?,?,?,?,'sending',?) ON CONFLICT(org,day,member,audience) DO UPDATE SET state='sending',updated=excluded.updated,attempts=attempts+1 WHERE attempts<3 AND (state='failed' OR (state='sending' AND updated<?))`,
        )
        .bind(...key, now, now - 900000)
        .run();
      if (!claim.meta.changes) continue;
      let status = 'sent';
      try {
        await send(env, {
          to: target.email,
          ...message(
            config,
            name,
            day,
            timezone,
            team,
            entries.filter((p) => team || p.id === id),
          ),
        });
      } catch {
        status = 'failed';
        console.error('Daily report delivery failed', org, audience);
      }
      await db
        .prepare(
          'UPDATE digest_deliveries SET state=? WHERE org=? AND day=? AND member=? AND audience=? AND updated=?',
        )
        .bind(status, ...key, now)
        .run();
    }
  }
}
