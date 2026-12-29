import { z } from 'zod';

import {
  macInstaller as mac,
  windowsInstaller as windows,
} from '../desktop-release';
import { Problem } from './activity';
import { sendEmail } from './email.service';

export function installationMail(to: string, org: string) {
  const subject = 'Set up ZeitPal for ' + org.replace(/[\r\n]+/g, ' ');
  const esc = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const heading = org + ' has assigned you ZeitPal desktop tracking.';
  const steps = [
    'Download and install ZeitPal on your work computer. These pilot builds are unsigned on Windows and not notarized on macOS. Check with your IT team if installation is blocked.',
    'Open ZeitPal and choose “Sign in & start tracking”. Use ' +
      to +
      ' in the browser. Finish signing in on this same computer. If this is your first time, join ' +
      org +
      '.',
    'Recording starts automatically when connected. Look for the recording indicator. You can pause, stop or sign out in the app. Reopening after quitting during recording starts a new session.',
  ];
  const privacy =
    'Your organization’s admins can see foreground app names, time per app and idle time. With project tracking on, admins can see active design filenames. Mac users can enable Accessibility for this. No folder paths, file contents, screenshots, keystrokes or URLs are recorded. Activity is retained for 30 days. You may receive a daily time total. Only organization admins see the app breakdown.';
  return {
    subject,
    to,
    text: [
      heading,
      ...steps,
      privacy,
      'Windows x64: ' + windows,
      'Apple silicon: ' + mac,
      'Activity and email settings: https://zeitpal.com/home/activity',
    ].join('\n\n'),
    html: `<main style="max-width:580px;margin:auto;font:16px/1.6 Arial;color:#153637"><strong>ZeitPal</strong><h2>${esc(heading)}</h2><ol>${steps.map((s) => '<li style="margin-bottom:12px">' + esc(s) + '</li>').join('')}</ol><p><a href="${windows}">Download for Windows x64</a> · <a href="${mac}">Download for Mac (Apple silicon)</a></p><p>${privacy}</p><a href="https://zeitpal.com/home/activity">Activity and email settings</a></main>`,
  };
}

export async function enrollment(
  env: CloudflareEnv,
  user: string,
  body: unknown,
  send = sendEmail,
) {
  const { org, emails, action } = z
    .object({
      org: z.string().min(1),
      emails: z
        .array(z.string().trim().email().max(254).toLowerCase())
        .min(1)
        .max(10),
      action: z.enum(['assign', 'cancelInvite']),
    })
    .parse(body);
  const q = (sql: string, ...v: unknown[]) => env.DB.prepare(sql).bind(...v);
  const admin = (await q(
    `SELECT o.name FROM organization_members m JOIN organizations o ON o.id=m.organization_id JOIN activity_settings s ON s.org=o.id AND s.enabled=1 WHERE m.organization_id=? AND m.user_id=? AND m.status='active' AND m.role='admin'`,
    org,
    user,
  ).first()) as { name: string } | null;
  if (!admin) throw new Problem(403, 'Enable tracking as an admin first.');
  if (action === 'assign') {
    const recent = await q(
      "SELECT count(*) n FROM audit_logs WHERE user_id=? AND action='activity.assign' AND created_at>=datetime('now','-1 hour')",
      user,
    ).first();
    if (Number(recent?.n) + new Set(emails).size > 100)
      throw new Problem(
        429,
        'Invitation limit reached. Please try again in an hour.',
      );
  }
  const results = [];
  for (const email of new Set(emails)) {
    const now = Date.now();
    const audit = q(
      "INSERT INTO audit_logs(organization_id,user_id,action,entity_type,entity_id) VALUES(?,?,?,'activity',?)",
      org,
      user,
      'activity.' + action,
      org,
    );
    const invite = await q(
      `SELECT i.id,i.accepted_at,i.expires_at,a.created_here FROM organization_invites i LEFT JOIN activity_invitations a ON a.invite=i.id WHERE i.organization_id=? AND lower(i.email)=?`,
      org,
      email,
    ).first();
    if (action === 'cancelInvite') {
      if (invite && invite.created_here != null && !invite.accepted_at) {
        await env.DB.batch([
          q('DELETE FROM activity_invitations WHERE invite=?', invite.id),
          ...(invite.created_here
            ? [
                q(
                  'DELETE FROM organization_invites WHERE id=? AND accepted_at IS NULL',
                  invite.id,
                ),
              ]
            : []),
          q('DELETE FROM activity_notices WHERE org=? AND email=?', org, email),
          audit,
        ]);
      }
      results.push({ email, status: 'Assignment cancelled' });
      continue;
    }
    const member = await q(
      'SELECT m.id,m.status FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND lower(u.email)=?',
      org,
      email,
    ).first();
    if (member && member.status !== 'active') {
      results.push({ email, status: 'Reactivate this member first' });
      continue;
    }
    if (!member && invite?.accepted_at) {
      results.push({ email, status: 'Manage this former member in Members' });
      continue;
    }
    const expire = new Date(now + 7 * 86400000).toISOString();
    const ops = [];
    if (member)
      ops.push(
        q('INSERT OR IGNORE INTO activity_members VALUES(?)', member.id),
      );
    else {
      const id = invite?.id ?? crypto.randomUUID();
      if (!invite)
        ops.push(
          q(
            "INSERT INTO organization_invites(id,organization_id,email,role,token,invited_by,expires_at) VALUES(?,?,?,'employee',?,?,?)",
            id,
            org,
            email,
            crypto.randomUUID(),
            user,
            expire,
          ),
        );
      else if (Date.parse(invite.expires_at) <= now) {
        if (!invite.created_here) {
          results.push({
            email,
            status: 'Renew the expired invitation in Members first',
          });
          continue;
        }
        ops.push(
          q(
            'UPDATE organization_invites SET token=?,expires_at=? WHERE id=? AND accepted_at IS NULL',
            crypto.randomUUID(),
            expire,
            id,
          ),
        );
      }
      ops.push(
        q(
          'INSERT OR IGNORE INTO activity_invitations VALUES(?,?,?)',
          id,
          invite ? 0 : 1,
          now,
        ),
      );
    }
    const claim = q(
      `INSERT INTO activity_notices VALUES(?,?,?,'sending') ON CONFLICT(org,email) DO UPDATE SET status='sending',sent_at=excluded.sent_at WHERE status='failed' OR sent_at<?`,
      org,
      email,
      now,
      now - 60000,
    );
    const saved = await env.DB.batch([...ops, audit, claim]);
    if (!saved.at(-1)?.meta.changes) {
      results.push({
        email,
        status: 'Recently emailed. Wait a minute before resending.',
      });
      continue;
    }
    let status = 'sent';
    try {
      await send(env, installationMail(email, admin.name));
    } catch {
      status = 'failed';
    }
    await q(
      'UPDATE activity_notices SET status=? WHERE org=? AND email=? AND sent_at=?',
      status,
      org,
      email,
      now,
    ).run();
    results.push({
      email,
      status:
        status === 'sent'
          ? 'Installation email sent'
          : 'Assigned, email failed. Please resend.',
    });
  }
  return { results };
}
