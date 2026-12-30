import { joinPath } from '~/lib/invitation-path';
import { invitation } from '~/lib/services/join';

export async function pendingInvitation(
  db: CloudflareEnv['DB'],
  email: string | null | undefined,
  sharedToken?: string,
) {
  // A shared invitation has no email record. Recheck it, even if the browser
  // returned through /home or another tab after authenticating.
  if (sharedToken && joinPath.test('/join/' + sharedToken)) {
    const link = await invitation(db, 'join', sharedToken);
    // A paused link has its own explanation and cannot be accepted.
    if (link) return '/join/' + sharedToken;
  }
  if (!email) return null;
  const invite = await db
    .prepare(
      `SELECT token FROM organization_invites
       WHERE lower(email) = lower(?) AND accepted_at IS NULL
         AND datetime(expires_at) > datetime('now')
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(email)
    .first<{ token: string }>();
  return invite?.token ? '/invite/' + encodeURIComponent(invite.token) : null;
}
