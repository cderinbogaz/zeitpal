import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { z } from 'zod';

import { defaults, digestSchema } from './digest-model';
import {
  type FileTime,
  type ProjectSettings,
  groupProjects,
  rulesSchema,
  validFile,
} from './projects';

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function check(
  value: unknown,
  status = 400,
  message = 'Invalid request',
): asserts value {
  if (!value) throw new Problem(status, message);
}
const uuid = () => crypto.randomUUID();
const token = () => uuid() + uuid();
async function hash(input: string) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}
const minute = 60000;
const eligibility = `JOIN organization_members m ON m.id=d.member AND m.status='active'
JOIN activity_settings s ON s.org=m.organization_id AND s.enabled=1
JOIN activity_members p ON p.member=m.id`;
export function service(db: CloudflareEnv['DB'], now = Date.now()) {
  const q = (sql: string, ...params: unknown[]) =>
    db.prepare(sql).bind(...params);
  const one = <T>(sql: string, ...params: unknown[]): Promise<T | null> =>
    q(sql, ...params).first();
  const rows = async <T>(sql: string, ...params: unknown[]): Promise<T[]> =>
    (await q(sql, ...params).all()).results;
  async function projectSettings(org: string): Promise<ProjectSettings> {
    const settings = await one<{
      enabled: number;
      rules: string;
      revision: string;
    }>('SELECT enabled,rules,revision FROM activity_projects WHERE org=?', org);
    return settings
      ? {
          enabled: !!settings.enabled,
          rules: rulesSchema.parse(JSON.parse(settings.rules)),
          revision: settings.revision,
        }
      : { enabled: false, rules: [], revision: '' };
  }
  const credentials = async () => {
    const access = token(),
      refresh = token();
    return {
      data: { access, refresh },
      values: [
        await hash(access),
        await hash(refresh),
        now + 15 * minute,
        now + 30 * 1440 * minute,
        now,
      ],
    };
  };
  async function desktop(
    action: string,
    input: unknown,
    bearer: string,
    _ip: string,
  ) {
    if (action === 'pair')
      throw new Problem(410, 'Download ZeitPal 0.2 or later to sign in.');
    check(bearer.length === 72, 401, 'Device authorization required');
    const key = await hash(bearer);
    if (action === 'token') {
      const { verifier } = z
        .object({ verifier: z.string().length(72) })
        .parse(input);
      const challenge = await hash(verifier);
      const grant = await one<{ organization: string }>(
        `SELECT o.name organization FROM device_pairings d ${eligibility} JOIN organizations o ON o.id=m.organization_id WHERE d.secret=? AND d.code=? AND d.expires>?`,
        key,
        challenge,
        now,
      );
      check(grant, 401, 'Sign-in expired. Sign in again.');
      const c = await credentials();
      const result = await db.batch([
        q(
          `INSERT INTO activity_devices SELECT ?,d.member,d.platform,?,?,?,?,? FROM device_pairings d ${eligibility} WHERE d.secret=? AND d.code=? AND d.expires>?`,
          uuid(),
          ...c.values,
          key,
          challenge,
          now,
        ),
        q(
          'DELETE FROM device_pairings WHERE secret=? AND code=?',
          key,
          challenge,
        ),
      ]);
      check(result[0]?.meta.changes, 403, 'Sign in again');
      return { ...c.data, organization: grant.organization };
    }
    if (action === 'refresh') {
      const c = await credentials();
      const updated = await q(
        `UPDATE activity_devices SET access=?,refresh=?,valid=?,expires=?,seen=? WHERE refresh=? AND expires>? AND member IN (SELECT d.member FROM activity_devices d ${eligibility} WHERE d.refresh=?)`,
        ...c.values,
        key,
        now,
        key,
      ).run();
      check(updated.meta.changes, 401, 'Reconnect device');
      return c.data;
    }
    const device = await one<{
      id: string;
      member: string;
      files: number | null;
    }>(
      `SELECT d.id,d.member,f.enabled files FROM activity_devices d ${eligibility} LEFT JOIN activity_projects f ON f.org=m.organization_id WHERE d.access=? AND d.valid>?`,
      key,
      now,
    );
    check(device, 401, 'Refresh device');
    const { id, member } = device;
    if (action === 'revoke') {
      await revoke(id, member);
      return { ok: true };
    }
    if (action === 'current')
      return (
        (await one(
          "SELECT id,state,seq,confirmed FROM work_sessions WHERE device=? AND state!='stopped'",
          id,
        )) ?? {}
      );
    if (action === 'sessions') {
      const session = z.object({ id: z.string().uuid() }).parse(input);
      await q(
        `INSERT OR IGNORE INTO work_sessions(id,member,device,started,confirmed,state)
 SELECT ?,?,?,?,?,'running' WHERE NOT EXISTS(SELECT 1 FROM work_sessions WHERE member=? AND confirmed>?)`,
        session.id,
        member,
        id,
        now,
        now,
        member,
        now,
      ).run();
      const result = await one(
        `SELECT id,started,state,seq FROM work_sessions WHERE id=? AND device=? AND state!='stopped'`,
        session.id,
        id,
      );
      check(result, 409, 'Close the open session in ZeitPal');
      return { ...result, files: !!device.files };
    }
    check(action === 'events', 404);
    return {
      ...(await ingest(id, input, !!device.files)),
      files: !!device.files,
    };
  }
  async function revoke(id: string, member: string) {
    await db.batch([
      q(
        "UPDATE work_sessions SET state='stopped',reason='revoked' WHERE device=? AND member=? AND state!='stopped'",
        id,
        member,
      ),
      q('DELETE FROM activity_devices WHERE id=? AND member=?', id, member),
    ]);
  }
  async function web(user: string, input: unknown) {
    const body = z
      .object({
        action: z.string(),
        known: z.string().max(200).optional(),
        digest: digestSchema.optional(),
        rules: rulesSchema.optional(),
        org: z.string().optional(),
        member: z.string().optional(),
        device: z.string().optional(),
        challenge: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        platform: z.enum(['macos', 'windows']).optional(),
        timezone: z.string().optional(),
        enabled: z.boolean().optional(),
        date: z.string().optional(),
      })
      .parse(input);
    const { action, org, member, device, enabled, timezone, date } = body;
    const orgs = await rows<{
      org: string;
      name: string;
      role: string;
      id: string;
      enabled: number;
      allowed: number;
      timezone: string;
    }>(
      `SELECT m.organization_id org,o.name,m.role,m.id,s.enabled,s.timezone,p.member IS NOT NULL allowed FROM organization_members m JOIN organizations o ON o.id=m.organization_id LEFT JOIN activity_settings s ON s.org=o.id LEFT JOIN activity_members p ON p.member=m.id WHERE m.user_id=? AND m.status='active'`,
      user,
    );
    if (action === 'organizations') return { orgs };
    const me = orgs.find((x) => x.org === org);
    check(me, 403, 'Membership required');
    const admin = me.role === 'admin';
    const audit = (verb: string, target: string) =>
      q(
        "INSERT INTO audit_logs(organization_id,user_id,action,entity_type,entity_id) VALUES(?,?,?,'activity',?)",
        me.org,
        user,
        'activity.' + verb,
        target,
      );
    if (action === 'emailPreferences') {
      const prefs = await one<{
        owner: string;
        digest: string | null;
        name: string;
      }>(
        `SELECT w.owner,w.digest,COALESCE(u.name,u.email) name FROM workspace_preferences w LEFT JOIN organization_members m ON m.id=w.owner AND m.organization_id=w.org AND m.status='active' AND m.role='admin' LEFT JOIN users u ON u.id=m.user_id WHERE w.org=?`,
        me.org,
      );
      const config = prefs?.digest
        ? digestSchema.parse(JSON.parse(prefs.digest))
        : { ...defaults, personal: false, team: false };
      const optedOut = !!(await one(
        'SELECT member FROM digest_optouts WHERE member=?',
        me.id,
      ));
      return {
        config: admin
          ? config
          : {
              ...defaults,
              team: false,
              personal: config.personal,
              hour: config.hour,
            },
        owner: admin ? prefs?.name : undefined,
        canEdit: admin && prefs?.owner === me.id,
        optedOut,
      };
    }
    if (action === 'personalEmail') {
      check(me.enabled && me.allowed && enabled !== undefined, 403);
      await q(
        enabled
          ? 'DELETE FROM digest_optouts WHERE member=?'
          : 'INSERT OR IGNORE INTO digest_optouts VALUES(?)',
        me.id,
      ).run();
      return { ok: true };
    }
    if (action === 'saveEmail') {
      check(admin && me.enabled && body.digest, 403);
      const result = await q(
        'UPDATE workspace_preferences SET digest=?,changed=? WHERE org=? AND owner=?',
        JSON.stringify(body.digest),
        now,
        me.org,
        me.id,
      ).run();
      check(
        result.meta.changes,
        403,
        'Only the workspace owner can edit emails',
      );
      await audit('edit_email', me.org).run();
      return { ok: true };
    }
    if (action === 'saveProjects') {
      check(admin && me.enabled, 403);
      check(enabled !== undefined && body.rules);
      await db.batch([
        q(
          'INSERT INTO activity_projects(org,enabled,rules,revision) VALUES(?,?,?,?) ON CONFLICT(org) DO UPDATE SET enabled=excluded.enabled,rules=excluded.rules,revision=excluded.revision',
          me.org,
          +enabled,
          JSON.stringify(body.rules),
          uuid(),
        ),
        audit(enabled ? 'projects_enabled' : 'projects_disabled', me.org),
      ]);
      return { ok: true };
    }
    if (action === 'settings') {
      check(admin, 403);
      check(
        enabled !== undefined &&
          timezone &&
          Intl.supportedValuesOf('timeZone')
            .concat(['UTC', 'Europe/Istanbul'])
            .includes(timezone),
      );
      const ops = [
        q(
          'INSERT INTO activity_settings(org,enabled,timezone) VALUES(?,?,?) ON CONFLICT(org) DO UPDATE SET enabled=excluded.enabled,timezone=excluded.timezone',
          org,
          +enabled,
          timezone,
        ),
        audit(enabled ? 'enable' : 'disable', me.org),
      ];
      ops.push(
        q(
          "INSERT OR IGNORE INTO workspace_preferences(org,owner,mode,changed) SELECT ?,?, 'both',? WHERE (SELECT COUNT(*) FROM organization_members WHERE organization_id=? AND role='admin' AND status='active')=1",
          me.org,
          me.id,
          now,
          me.org,
        ),
      );
      if (!enabled)
        ops.push(
          q(
            "UPDATE workspace_preferences SET digest=NULL,mode='leave',changed=? WHERE org=?",
            now,
            me.org,
          ),
        );
      if (enabled && !me.enabled)
        ops.push(
          q(
            "UPDATE workspace_preferences SET mode='both',digest=?,changed=? WHERE org=? AND owner=?",
            JSON.stringify(defaults),
            now,
            me.org,
            me.id,
          ),
        );
      if (!enabled)
        ops.push(
          q(
            'DELETE FROM organization_invites WHERE organization_id=? AND accepted_at IS NULL AND id IN (SELECT invite FROM activity_invitations WHERE created_here=1)',
            me.org,
          ),
          q(
            'DELETE FROM activity_invitations WHERE invite IN (SELECT id FROM organization_invites WHERE organization_id=?)',
            me.org,
          ),
          q('DELETE FROM activity_notices WHERE org=?', me.org),
          q(
            'UPDATE activity_projects SET enabled=0,revision=? WHERE org=?',
            uuid(),
            me.org,
          ),
        );
      if (!enabled)
        for (const sql of [
          "UPDATE work_sessions SET state='stopped',reason='disabled' WHERE state!='stopped' AND",
          'DELETE FROM activity_devices WHERE',
          'DELETE FROM device_pairings WHERE',
          'DELETE FROM activity_members WHERE',
        ])
          ops.push(
            q(
              sql +
                ' member IN (SELECT id FROM organization_members WHERE organization_id=?)',
              org,
            ),
          );
      await db.batch(ops);
      return { ok: true };
    }
    if (action === 'latest') {
      check(
        me.enabled && me.allowed,
        403,
        'Tracking is disabled for this account',
      );
      // Always derive the membership from the signed-in user. Never accept
      // a session ID or employee ID as authority to read app details.
      const session = await one<{
        id: string;
        started: number;
        confirmed: number;
        state: string;
        seq: number;
      }>(
        'SELECT id,started,confirmed,state,seq FROM work_sessions WHERE member=? ORDER BY started DESC,rowid DESC LIMIT 1',
        me.id,
      );
      if (!session) return { session: null };
      const { id, ...timing } = session;
      const projects = admin ? await projectSettings(me.org) : undefined;
      const revision = [
        projects?.revision,
        me.role,
        id,
        session.seq,
        session.state,
        me.timezone,
      ].join('/');
      // Avoid re-reading a full workday on each poll while the timer is stopped.
      if (body.known === revision) return { unchanged: true };
      if (!admin) {
        const total = await one<{ ms: number }>(
          `SELECT COALESCE(SUM(json_extract(j.value,'$.ms')),0) ms FROM work_events e,json_each(e.payload,'$.parts') j WHERE e.session=? AND e.seq<=? AND json_extract(j.value,'$.kind') IN ('app','idle','unknown')`,
          id,
          session.seq,
        );
        return {
          session: {
            ...timing,
            revision,
            timezone: me.timezone,
            tracked: total?.ms ?? 0,
          },
        };
      }
      const parts = await rows<{
        key: string;
        file: string | null;
        ms: number;
      }>(
        `SELECT COALESCE('app:' || json_extract(j.value,'$.app'),json_extract(j.value,'$.kind')) AS key,
        json_extract(j.value,'$.file') file, SUM(json_extract(j.value,'$.ms')) AS ms FROM work_events e,json_each(e.payload,'$.parts') j
        WHERE e.session=? AND e.seq<=? GROUP BY 1,2`,
        id,
        session.seq,
      );
      const bucket: Record<string, number> = {};
      const files: FileTime[] = [];
      for (const { key, ms, file } of parts) {
        bucket[key] = (bucket[key] || 0) + ms;
        if (file) files.push({ app: key.slice(4), member: me.id, file, ms });
      }
      return {
        session: {
          ...timing,
          revision,
          timezone: me.timezone,
          bucket,
          projects: groupProjects(files, projects?.rules ?? []),
        },
      };
    }
    if (action === 'info') {
      const pending = admin
        ? await rows(
            `SELECT i.email,i.expires_at,n.status FROM activity_invitations a JOIN organization_invites i ON i.id=a.invite LEFT JOIN activity_notices n ON n.org=i.organization_id AND n.email=i.email WHERE i.organization_id=? AND i.accepted_at IS NULL`,
            org,
          )
        : [];
      const people = await rows(
        `SELECT m.id,u.email,COALESCE(u.name,u.email) name,p.member IS NOT NULL allowed,n.status,
          (SELECT w.id || '/' || w.seq || '/' || w.state FROM work_sessions w WHERE w.member=m.id ORDER BY w.started DESC,w.rowid DESC LIMIT 1) revision
          FROM organization_members m JOIN users u ON u.id=m.user_id LEFT JOIN activity_members p ON p.member=m.id LEFT JOIN activity_notices n ON n.org=m.organization_id AND n.email=u.email WHERE m.organization_id=? AND m.status='active' AND (? OR m.id=?)`,
        org,
        +admin,
        me.id,
      );
      const devices = await rows(
        `SELECT d.id,d.member,d.platform,d.seen,w.id session,w.state,w.confirmed FROM activity_devices d JOIN organization_members m ON m.id=d.member LEFT JOIN work_sessions w ON w.device=d.id AND w.state!='stopped' WHERE m.organization_id=? AND d.expires>? AND (? OR d.member=?)`,
        org,
        now,
        +admin,
        me.id,
      );
      return {
        projects: admin ? await projectSettings(me.org) : undefined,
        people,
        pending,
        devices,
        today: formatInTimeZone(now, me.timezone || 'UTC', 'yyyy-MM-dd'),
      };
    }
    check(me.enabled, 403, 'Activity is disabled');
    if (action === 'connect') {
      check(
        me.allowed && body.challenge && body.platform,
        403,
        'Ask your admin to assign tracking to this account.',
      );
      const grant = token();
      const saved = await q(
        `INSERT OR IGNORE INTO device_pairings(secret,code,platform,expires,member,source)
        SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM device_pairings WHERE member=? AND expires>?)<10`,
        await hash(grant),
        body.challenge,
        body.platform,
        now + 120000,
        me.id,
        'browser',
        me.id,
        now,
      ).run();
      check(
        saved.meta.changes,
        409,
        'Start sign-in again from the desktop app.',
      );
      return { grant };
    }
    if (action === 'team') {
      check(admin, 403);
      await audit('team', me.org).run();
      return report(me.org, null, date);
    }
    check(
      member &&
        (admin || member === me.id) &&
        (await one(
          "SELECT id FROM organization_members WHERE id=? AND organization_id=? AND status='active'",
          member,
          org,
        )),
      403,
      'Member unavailable',
    );
    if (action === 'allow') {
      check(admin && enabled !== undefined, 403);
      await db.batch(
        enabled
          ? [
              q('INSERT OR IGNORE INTO activity_members VALUES(?)', member),
              audit('allow', member),
            ]
          : [
              q(
                "UPDATE work_sessions SET state='stopped',reason='disabled' WHERE member=? AND state!='stopped'",
                member,
              ),
              q('DELETE FROM activity_devices WHERE member=?', member),
              q('DELETE FROM activity_members WHERE member=?', member),
              q(
                'DELETE FROM activity_notices WHERE org=? AND email IN (SELECT email FROM users WHERE id=(SELECT user_id FROM organization_members WHERE id=?))',
                me.org,
                member,
              ),
              audit('remove', member),
            ],
      );
    } else if (action === 'report') {
      check(
        admin,
        403,
        'Only organization admins can view application breakdowns.',
      );
      if (member !== me.id) await audit('report', member).run();
      return report(me.org, member, date);
    } else if (action === 'revoke' && device) {
      await revoke(device, member);
      await audit(action, member).run();
    } else if (action === 'close' && body.device) {
      await db.batch([
        q(
          "UPDATE work_sessions SET state='stopped',reason='manual' WHERE member=? AND id=? AND state!='stopped'",
          member,
          body.device,
        ),
        audit(action, member),
      ]);
    } else throw new Problem(400, 'Unknown action');
    return { ok: true };
  }
  async function ingest(device: string, input: unknown, files: boolean) {
    const event = z
      .object({
        id: z.string().uuid(),
        seq: z.number().int().positive(),
        start: z.number().int().nonnegative(),
        state: z.enum(['running', 'paused', 'stopped']),
        parts: z
          .array(
            z
              .object({
                kind: z.enum(['app', 'idle', 'unknown', 'gap', 'paused']),
                app: z
                  .string()
                  .regex(/^[\p{L}\p{N}_.()+ -]{1,90}$/u)
                  .optional(),
                file: z.string().min(1).max(320).optional(),
                ms: z.number().int().positive().max(86400000),
              })
              .strict(),
          )
          .max(100),
      })
      .strict()
      .parse(input);
    const { id, seq, start, state, parts } = event;
    const original = JSON.stringify(event);
    for (const part of parts) {
      if (part.file !== undefined) {
        check(part.kind === 'app' && validFile(part.app, part.file));
        if (!files) delete part.file;
      }
    }
    const payload = JSON.stringify(event);
    const s = await one<{ seq: number; confirmed: number; state: string }>(
      'SELECT seq,confirmed,state FROM work_sessions WHERE id=? AND device=?',
      id,
      device,
    );
    check(s, 403);
    if (seq <= s.seq) {
      const stored = await one<{ payload: string }>(
        'SELECT payload FROM work_events WHERE session=? AND seq=?',
        id,
        seq,
      );
      // The first delivery may have arrived while filenames were disabled.
      for (const part of parts) delete part.file;
      check(
        stored &&
          (stored.payload === original ||
            stored.payload === JSON.stringify(event)),
        409,
        'Conflicting replay',
      );
      return { seq };
    }
    check(
      s.state !== 'stopped' && seq === s.seq + 1 && start === s.confirmed,
      409,
      'Expected sequence ' + (s.seq + 1),
    );
    check(parts.length || state !== s.state);
    let end = start;
    for (const part of parts) {
      check((part.kind === 'app') === !!part.app);
      check((s.state === 'paused') === (part.kind === 'paused'));
      end += part.ms;
    }
    check(end <= now + 5000, 409, 'Check device time');
    const result = await db.batch([
      q(
        `INSERT INTO work_events SELECT id,?,?,?,? FROM work_sessions WHERE id=? AND device=? AND seq=? AND state=? AND confirmed=?`,
        seq,
        start,
        end,
        payload,
        id,
        device,
        s.seq,
        s.state,
        start,
      ),
      q(
        'UPDATE work_sessions SET seq=?,confirmed=?,state=? WHERE id=? AND device=? AND seq=? AND state=? AND confirmed=?',
        seq,
        end,
        state,
        id,
        device,
        s.seq,
        s.state,
        start,
      ),
      q('UPDATE activity_devices SET seen=? WHERE id=?', now, device),
    ]);
    check(
      result[0]?.meta.changes && result[1]?.meta.changes,
      409,
      'Concurrent update',
    );
    return { seq };
  }
  async function report(org: string, member: string | null, date?: string) {
    check(
      date &&
        /^\d{4}-\d\d-\d\d$/.test(date) &&
        Number.isFinite(Date.parse(date)),
    );
    const settings = await one<{ timezone: string }>(
      'SELECT timezone FROM activity_settings WHERE org=?',
      org,
    );
    check(settings);
    const zone = settings.timezone;
    const next = new Date(Date.parse(date) + 86400000)
      .toISOString()
      .slice(0, 10);
    const start = fromZonedTime(date + 'T00:00:00', zone).getTime(),
      end = fromZonedTime(next + 'T00:00:00', zone).getTime();
    const data = await rows<{
      member: string;
      started: number;
      payload: string;
    }>(
      `SELECT w.member,e.started,e.payload FROM organization_members m JOIN work_sessions w ON w.member=m.id JOIN work_events e ON e.session=w.id WHERE m.organization_id=? AND m.status='active' AND (? IS NULL OR m.id=?) AND w.started<? AND w.confirmed>? AND e.started<? AND e.ended>?`,
      org,
      member,
      member,
      end,
      start,
      end,
      start,
    );
    const files = new Map<string, FileTime>();
    const totals: Record<string, Record<string, number>> = Object.create(null);
    for (const row of data) {
      let t = row.started;
      const bucket = (totals[row.member] ??= Object.create(null));
      for (const part of JSON.parse(row.payload).parts) {
        const ms = Math.min(end, t + part.ms) - Math.max(start, t);
        const key = part.app ? 'app:' + part.app : part.kind;
        if (ms > 0) bucket[key] = (bucket[key] || 0) + ms;
        if (ms > 0 && part.file && part.app) {
          const id = JSON.stringify([row.member, part.app, part.file]);
          const file = files.get(id) ?? {
            member: row.member,
            app: part.app,
            file: part.file,
            ms: 0,
          };
          file.ms += ms;
          files.set(id, file);
        }
        t += part.ms;
      }
    }
    return {
      totals,
      projects: groupProjects(
        files.values(),
        (await projectSettings(org)).rules,
      ),
    };
  }
  return { desktop, web, report };
}
