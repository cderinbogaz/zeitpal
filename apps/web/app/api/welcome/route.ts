import { getCloudflareContext } from '@opennextjs/cloudflare';
import { z } from 'zod';

import {
  badRequest,
  forbidden,
  success,
  unauthorized,
} from '~/lib/api/responses';
import { auth } from '~/lib/auth/auth';
import { destination, memberContext, welcomePath } from '~/lib/services/join';

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return unauthorized();
  const input = z
    .discriminatedUnion('action', [
      z
        .object({
          org: z.string().min(1),
          action: z.literal('choose'),
          mode: z.enum(['leave', 'activity', 'both']),
        })
        .strict(),
      z
        .object({ org: z.string().min(1), action: z.literal('finish') })
        .strict(),
    ])
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return badRequest('Choose what you want to track.');
  const { org } = input.data;
  const db = getCloudflareContext().env.DB;
  const member = await memberContext(db, session.user.id, org);
  if (member?.status !== 'active') return forbidden();
  if (input.data.action === 'choose') {
    const { mode } = input.data;
    if (member.workspace !== 'both' && mode !== member.workspace)
      return forbidden(
        'This option is unavailable. Refresh to see your workspace settings.',
      );
    await db
      .prepare(
        `INSERT INTO member_tracking_preferences(member,mode) VALUES(?,?)
      ON CONFLICT(member) DO UPDATE SET mode=excluded.mode`,
      )
      .bind(member.id, mode)
      .run();
    return success({ next: welcomePath(org) });
  }
  if (!member.preference) return success({ next: welcomePath(org) });
  await db
    .prepare('DELETE FROM member_welcome WHERE member=?')
    .bind(member.id)
    .run();
  return success({ next: destination(org, member.mode) });
}
