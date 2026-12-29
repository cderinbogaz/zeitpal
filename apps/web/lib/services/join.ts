import type { TrackingMode } from '~/components/tracking-options';

type DB = CloudflareEnv['DB'];
type Identity = { id: string; email: string };
export type LinkAction = 'read' | 'create' | 'pause' | 'resume';
export async function manageLink(
  db: DB,
  user: string,
  org: string,
  action: LinkAction,
) {
  const admin =
    "SELECT 1 FROM organization_members WHERE organization_id=? AND user_id=? AND status='active' AND role='admin'";
  const auth = db.prepare(admin).bind(org, user);
  if (!(await auth.first())) return null;
  if (action !== 'read') {
    const write =
      action === 'create'
        ? db
            .prepare(
              `INSERT OR IGNORE INTO organization_join_links(org,token) SELECT ?,? WHERE EXISTS(${admin})`,
            )
            .bind(org, crypto.randomUUID(), org, user)
        : db
            .prepare(
              `UPDATE organization_join_links SET enabled=? WHERE org=? AND EXISTS(${admin}) AND enabled<>?`,
            )
            .bind(
              +(action === 'resume'),
              org,
              org,
              user,
              +(action === 'resume'),
            );
    await db.batch([
      write,
      db
        .prepare(
          "INSERT INTO audit_logs(organization_id,user_id,action,entity_type,entity_id) SELECT ?,?,?,'organization',? WHERE changes()>0",
        )
        .bind(org, user, 'join_link.' + action, org),
    ]);
  }
  const link = await db
    .prepare(
      `SELECT token,enabled FROM organization_join_links WHERE org=? AND EXISTS(${admin})`,
    )
    .bind(org, org, user)
    .first<{ token: string; enabled: number }>();
  return {
    path: link ? '/join/' + link.token : null,
    enabled: !!link?.enabled,
  };
}

export type Kind = 'join' | 'invite';
type Invitation = {
  org: string;
  name: string;
  enabled: number;
  email: string | null;
  role: string | null;
  accepted: string | null;
};
export async function invitation(db: DB, kind: Kind, token: string) {
  const sql =
    kind === 'join'
      ? `SELECT l.org,o.name,l.enabled,NULL email,NULL role,NULL accepted FROM organization_join_links l JOIN organizations o ON o.id=l.org WHERE l.token=?`
      : `SELECT i.organization_id org,o.name,datetime(i.expires_at)>datetime('now') enabled,i.email,i.role,i.accepted_at accepted FROM organization_invites i JOIN organizations o ON o.id=i.organization_id WHERE i.token=?`;
  return db.prepare(sql).bind(token).first<Invitation>();
}
export async function memberContext(db: DB, user: string, org: string) {
  const row = await db
    .prepare(
      `SELECT m.id,m.status,m.role,o.name,CASE WHEN COALESCE(s.enabled,0)=0 THEN 'leave' WHEN w.mode='activity' THEN 'activity' ELSE 'both' END workspace,
    p.mode preference, r.member IS NOT NULL pending,
    (s.enabled=1 AND a.member IS NOT NULL) assigned, f.enabled files, EXISTS(SELECT 1 FROM activity_devices d WHERE d.member=m.id) connected
    FROM organization_members m JOIN organizations o ON o.id=m.organization_id
    LEFT JOIN member_tracking_preferences p ON p.member=m.id
    LEFT JOIN workspace_preferences w ON w.org=o.id LEFT JOIN member_welcome r ON r.member=m.id
    LEFT JOIN activity_settings s ON s.org=o.id LEFT JOIN activity_members a ON a.member=m.id
    LEFT JOIN activity_projects f ON f.org=o.id WHERE m.user_id=? AND m.organization_id=?`,
    )
    .bind(user, org)
    .first<{
      id: string;
      status: string;
      role: string;
      name: string;
      workspace: TrackingMode;
      preference: TrackingMode | null;
      pending: number;
      assigned: number;
      files: number;
      connected: number;
    }>();
  if (!row) return null;
  // If an admin later disables a feature, ignore incompatible landing choices.
  const preference =
    row.workspace === 'both' || row.preference === row.workspace
      ? row.preference
      : null;
  return { ...row, preference, mode: preference ?? row.workspace };
}
export const destination = (org: string, mode: string | null) =>
  mode === 'activity'
    ? '/home/activity?org=' + encodeURIComponent(org)
    : '/home';
export const welcomePath = (org: string) =>
  '/welcome/' + encodeURIComponent(org);
export const inactiveMessage =
  'Your membership is inactive. Ask your organization admin to restore access.';
export const otherMessage =
  'This account belongs to another workspace. Switch to the work email you use for this organization.';
export async function otherWorkspace(db: DB, user: string, org: string) {
  // Leave balances are unique per user, type and year, and leave views use one active workspace.
  return !!(await db
    .prepare(
      "SELECT 1 FROM organization_members WHERE user_id=? AND organization_id<>? AND status='active'",
    )
    .bind(user, org)
    .first());
}
export async function acceptInvitation(
  db: DB,
  kind: Kind,
  token: string,
  user: Identity,
) {
  const link = await invitation(db, kind, token);
  if (!link)
    return {
      error:
        'This invitation is unavailable. Ask your admin for the organization link.',
    };
  const { org, name } = link;
  const q = (sql: string, ...values: unknown[]) =>
    db.prepare(sql).bind(...values);
  const existing = await memberContext(db, user.id, org);
  if (existing && existing.status !== 'active')
    return { error: inactiveMessage };
  if (!existing) {
    if (!link.enabled || link.accepted)
      return {
        error: 'This invitation is paused or expired. Ask your admin for help.',
      };
    if (link.email && link.email.toLowerCase() !== user.email.toLowerCase())
      return { error: 'Use the work email that received the invitation.' };
    if (await otherWorkspace(db, user.id, org)) return { error: otherMessage };
    const id = crypto.randomUUID();
    // Resolve a valid personal assignment from the authenticated account, even
    // when the employee followed the shared link. No role comes from the client.
    const matching = `SELECT i.id FROM organization_invites i JOIN users u ON u.id=? AND lower(u.email)=lower(i.email)
    WHERE i.organization_id=? AND i.accepted_at IS NULL AND datetime(i.expires_at)>datetime('now') AND (?='join' OR i.token=?) ORDER BY i.created_at DESC LIMIT 1`;
    const invite = [user.id, org, kind, token];
    const guard =
      kind === 'join'
        ? 'EXISTS(SELECT 1 FROM organization_join_links WHERE org=? AND token=? AND enabled=1)'
        : 'i.token=? AND i.organization_id=?';
    const params = kind === 'join' ? [org, token] : [token, org];
    // The randomly generated membership id gates all additional writes. A
    // concurrent acceptance, removal or pause can't initialize a second member.
    await db.batch([
      q(
        `INSERT OR IGNORE INTO organization_members(id,organization_id,user_id,role,status,joined_at)
       SELECT ?,?,u.id,COALESCE(i.role,'member'),'active',datetime('now') FROM users u
       LEFT JOIN organization_invites i ON i.id=(${matching})
       WHERE u.id=? AND lower(u.email)=lower(?) AND ${guard}
       AND NOT EXISTS(SELECT 1 FROM organization_members WHERE user_id=u.id AND status='active')`,
        id,
        org,
        ...invite,
        user.id,
        user.email,
        ...params,
      ),
      q(
        `INSERT OR IGNORE INTO activity_members(member)
       SELECT m.id FROM organization_members m JOIN activity_settings s ON s.org=m.organization_id AND s.enabled=1
       JOIN activity_invitations a ON a.invite=(${matching}) WHERE m.id=?`,
        ...invite,
        id,
      ),
      q(
        `INSERT OR IGNORE INTO team_members(id,team_id,user_id,is_lead)
       SELECT ?,t.id,m.user_id,0 FROM organization_members m JOIN organization_invites i ON i.id=(${matching})
       JOIN teams t ON t.id=i.team_id AND t.organization_id=m.organization_id WHERE m.id=?`,
        crypto.randomUUID(),
        ...invite,
        id,
      ),
      q(
        `DELETE FROM activity_invitations WHERE invite=(${matching}) AND EXISTS(SELECT 1 FROM organization_members WHERE id=?)`,
        ...invite,
        id,
      ),
      q(
        `UPDATE organization_invites SET accepted_at=datetime('now') WHERE id=(${matching}) AND EXISTS(SELECT 1 FROM organization_members WHERE id=?)`,
        ...invite,
        id,
      ),
      q(
        `INSERT OR IGNORE INTO leave_balances(organization_id,user_id,leave_type_id,year,entitled)
       SELECT o.id,m.user_id,l.id,CAST(strftime('%Y','now') AS INTEGER),
       CASE WHEN l.code='vacation' THEN COALESCE(o.default_vacation_days,30) ELSE COALESCE(l.default_days_per_year,0) END
       FROM organization_members m JOIN organizations o ON o.id=m.organization_id JOIN leave_types l ON l.organization_id IS NULL AND l.is_active=1 WHERE m.id=?`,
        id,
      ),
      q(
        'INSERT INTO member_welcome SELECT id FROM organization_members WHERE id=?',
        id,
      ),
      q(
        "INSERT INTO audit_logs(organization_id,user_id,action,entity_type,entity_id) SELECT organization_id,user_id,?,'member',id FROM organization_members WHERE id=?",
        'member.joined_by_' + kind,
        id,
      ),
    ]);
  }
  const member = existing ?? (await memberContext(db, user.id, org));
  if (member?.status !== 'active')
    return {
      error:
        'Could not join. Check your account and ask your admin if this link is still active.',
    };
  return {
    success: true,
    organizationId: org,
    organizationName: name,
    role: member.role,
    next: member.pending ? welcomePath(org) : destination(org, member.mode),
  };
}
