import { getCloudflareContext } from '@opennextjs/cloudflare';

import {
  badRequest,
  forbidden,
  success,
  unauthorized,
} from '~/lib/api/responses';
import { auth } from '~/lib/auth/auth';
import { destination, memberContext } from '~/lib/services/join';

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return unauthorized();
  const org = (await request.json().catch(() => null))?.org;
  if (typeof org !== 'string') return badRequest('Choose a workspace.');
  const db = getCloudflareContext().env.DB;
  const member = await memberContext(db, session.user.id, org);
  if (member?.status !== 'active') return forbidden();
  await db
    .prepare('DELETE FROM member_welcome WHERE member=?')
    .bind(member.id)
    .run();
  return success({ next: destination(org, member.mode) });
}
