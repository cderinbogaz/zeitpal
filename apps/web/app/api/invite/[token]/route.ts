import { NextRequest } from 'next/server';

import { getCloudflareContext } from '@opennextjs/cloudflare';

import { badRequest, notFound, success } from '~/lib/api/responses';
import { accept } from '~/lib/server/accept-invitation';

interface InviteRow {
  id: string;
  organization_id: string;
  email: string;
  role: string;
  token: string;
  invited_by: string;
  team_id: string | null;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  organization_name: string;
  inviter_name: string | null;
  inviter_email: string;
}

/**
 * GET /api/invite/[token]
 * Get invite details by token (public endpoint)
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const { env } = getCloudflareContext();
  const db = env.DB;

  // Get invite with organization and inviter details
  const invite = await db
    .prepare(
      `SELECT
        i.id, i.organization_id, i.email, i.role, i.token, i.team_id,
        i.invited_by, i.expires_at, i.accepted_at, i.created_at,
        o.name as organization_name,
        u.name as inviter_name, u.email as inviter_email
       FROM organization_invites i
       JOIN organizations o ON i.organization_id = o.id
       JOIN users u ON i.invited_by = u.id
       WHERE i.token = ?`,
    )
    .bind(token)
    .first<InviteRow>();

  if (!invite) {
    return notFound('Invite not found');
  }

  // Check if already accepted
  if (invite.accepted_at) {
    return badRequest('This invite has already been accepted');
  }

  // Check if expired
  if (new Date(invite.expires_at) < new Date()) {
    return badRequest('This invite has expired');
  }

  return success({
    id: invite.id,
    email: invite.email,
    role: invite.role,
    organizationName: invite.organization_name,
    inviterName: invite.inviter_name || invite.inviter_email,
    expiresAt: invite.expires_at,
  });
}

/**
 * POST /api/invite/[token]
 * Accept an invite (requires authentication)
 */
export function POST(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return accept('invite', params);
}
